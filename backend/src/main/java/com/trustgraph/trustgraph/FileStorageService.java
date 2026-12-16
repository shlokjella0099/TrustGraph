package com.trustgraph.trustgraph;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import jakarta.annotation.PreDestroy;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

@Service
public class FileStorageService {

    private static final long MAX_FILE_SIZE = 25L * 1024 * 1024;
    private static final Set<String> ALLOWED_EXTENSIONS =
            Set.of("pdf", "png", "jpg", "jpeg", "doc", "docx", "txt");

    private final Path storageRoot;
    private final String provider;
    private final String bucket;
    private final S3Client s3;

    public FileStorageService(
            @Value("${trustgraph.storage.directory:uploads}") String directory,
            @Value("${trustgraph.storage.provider:local}") String provider,
            @Value("${trustgraph.storage.s3.endpoint:}") String endpoint,
            @Value("${trustgraph.storage.s3.region:ap-south-1}") String region,
            @Value("${trustgraph.storage.s3.bucket:}") String bucket,
            @Value("${trustgraph.storage.s3.access-key:}") String accessKey,
            @Value("${trustgraph.storage.s3.secret-key:}") String secretKey)
            throws IOException {

        this.storageRoot = Path.of(directory).toAbsolutePath().normalize();
        this.provider = provider.trim().toLowerCase(Locale.ROOT);
        this.bucket = bucket;

        if ("s3".equals(this.provider)) {
            if (endpoint.isBlank() || region.isBlank() || bucket.isBlank()
                    || accessKey.isBlank() || secretKey.isBlank()) {
                throw new IllegalStateException(
                        "S3 storage is enabled but its configuration is incomplete.");
            }

            this.s3 = S3Client.builder()
                    .endpointOverride(URI.create(endpoint))
                    .region(Region.of(region))
                    .credentialsProvider(StaticCredentialsProvider.create(
                            AwsBasicCredentials.create(accessKey, secretKey)))
                    .serviceConfiguration(S3Configuration.builder()
                            .pathStyleAccessEnabled(true)
                            .build())
                    .build();
        } else if ("local".equals(this.provider)) {
            Files.createDirectories(storageRoot);
            this.s3 = null;
        } else {
            throw new IllegalArgumentException(
                    "Unsupported storage provider. Use local or s3.");
        }
    }

    public StoredFile store(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Choose a non-empty file.");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("File exceeds the 25 MB upload limit.");
        }

        String originalName = file.getOriginalFilename() == null
                ? "document" : file.getOriginalFilename();

        String cleanName = Path.of(originalName.replace('\\', '/'))
                .getFileName().toString().trim();

        if (cleanName.isBlank() || cleanName.length() > 255) {
            throw new IllegalArgumentException("Invalid filename.");
        }

        int dot = cleanName.lastIndexOf('.');
        if (dot < 1 || dot == cleanName.length() - 1) {
            throw new IllegalArgumentException("File extension is missing.");
        }

        String extension = cleanName.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException(
                    "Unsupported file type. Allowed: PDF, PNG, JPG, DOC, DOCX and TXT.");
        }

        validateFileContent(file, extension);

        String key = "s3".equals(provider)
                ? "documents/" + UUID.randomUUID() + "." + extension
                : UUID.randomUUID() + "." + extension;

        String hash;
        try (InputStream input = file.getInputStream()) {
            hash = sha256(input);
        }

        if ("s3".equals(provider)) {
            try (InputStream input = file.getInputStream()) {
                putObject(key, input, file.getSize(),
                        detectContentType(extension));
            }
        } else {
            Path destination = resolveLocalPath(key);
            try (InputStream input = file.getInputStream()) {
                Files.copy(input, destination);
            }
        }

        return new StoredFile(
                cleanName, extension, key, file.getSize(),
                hash, detectContentType(extension));
    }

    private void validateFileContent(MultipartFile file, String extension)
            throws IOException {

        if ("docx".equals(extension)) {
            boolean contentTypesFound = false;
            boolean documentFound = false;

            try (ZipInputStream zip = new ZipInputStream(file.getInputStream())) {
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    if ("[Content_Types].xml".equals(entry.getName())) {
                        contentTypesFound = true;
                    }
                    if ("word/document.xml".equals(entry.getName())) {
                        documentFound = true;
                    }
                }
            }

            if (!contentTypesFound || !documentFound) {
                throw new IllegalArgumentException(
                        "File contents do not match the selected file type.");
            }
            return;
        }

        byte[] expected = switch (extension) {
            case "pdf" -> new byte[]{'%', 'P', 'D', 'F', '-'};
            case "png" -> new byte[]{
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
            };
            case "jpg", "jpeg" -> new byte[]{
                (byte) 0xFF, (byte) 0xD8, (byte) 0xFF
            };
            case "doc" -> new byte[]{
                (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0,
                (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
            };
            default -> null;
        };

        if (expected == null) {
            return;
        }

        try (InputStream input = file.getInputStream()) {
            if (!Arrays.equals(expected, input.readNBytes(expected.length))) {
                throw new IllegalArgumentException(
                        "File contents do not match the selected file type.");
            }
        }
    }

    public String createSnapshot(
            String sourceKey, Long documentId,
            Integer versionNumber, String expectedHash) throws IOException {

        if (!exists(sourceKey)) {
            throw new IOException("Source file is unavailable.");
        }

        if (!hash(sourceKey).equalsIgnoreCase(expectedHash)) {
            throw new IOException(
                    "Source file hash does not match the recorded fingerprint.");
        }

        String extension = getExtension(sourceKey);
        String snapshotKey;

        if ("s3".equals(provider)) {
            snapshotKey = "versions/" + documentId + "/v"
                    + versionNumber + "-" + UUID.randomUUID() + extension;
        } else {
            Path directory = storageRoot.resolve("versions")
                    .resolve(String.valueOf(documentId)).normalize();

            if (!directory.startsWith(storageRoot)) {
                throw new IOException("Invalid snapshot directory.");
            }

            Files.createDirectories(directory);
            snapshotKey = directory.resolve(
                    "v" + versionNumber + "-" + UUID.randomUUID() + extension)
                    .toAbsolutePath().normalize().toString();
        }

        try (InputStream input = openStream(sourceKey)) {
            putOrCopyLocal(snapshotKey, input, size(sourceKey),
                    detectContentType(extension));
        }

        if (!hash(snapshotKey).equalsIgnoreCase(expectedHash)) {
            delete(snapshotKey);
            throw new IOException("Snapshot integrity verification failed.");
        }

        return snapshotKey;
    }

    private void putOrCopyLocal(
            String key, InputStream input, long length, String contentType)
            throws IOException {

        if ("s3".equals(provider)) {
            putObject(key, input, length, contentType);
        } else {
            Path destination = resolveLocalPath(key);
            Files.copy(input, destination);
        }
    }

    private void putObject(
            String key, InputStream input, long length, String contentType) {

        s3.putObject(
                PutObjectRequest.builder()
                        .bucket(bucket)
                        .key(key)
                        .contentType(contentType)
                        .contentLength(length)
                        .build(),
                RequestBody.fromInputStream(input, length));
    }

    public InputStream openStream(String key) throws IOException {
        if ("s3".equals(provider)) {
            try {
                ResponseInputStream<?> input = s3.getObject(
                        GetObjectRequest.builder()
                                .bucket(bucket)
                                .key(validateKey(key))
                                .build());
                return input;
            } catch (S3Exception ex) {
                throw new IOException("Stored file could not be opened.", ex);
            }
        }

        return Files.newInputStream(resolveLocalPath(key));
    }

    public boolean exists(String key) throws IOException {
        if (key == null || key.isBlank()) {
            return false;
        }

        if ("s3".equals(provider)) {
            try {
                s3.headObject(HeadObjectRequest.builder()
                        .bucket(bucket)
                        .key(validateKey(key))
                        .build());
                return true;
            } catch (S3Exception ex) {
                if (ex.statusCode() == 404 || ex instanceof NoSuchKeyException) {
                    return false;
                }
                throw new IOException("Could not check stored file.", ex);
            }
        }

        return Files.isRegularFile(resolveLocalPath(key));
    }

    public long size(String key) throws IOException {
        if ("s3".equals(provider)) {
            try {
                return s3.headObject(HeadObjectRequest.builder()
                        .bucket(bucket)
                        .key(validateKey(key))
                        .build()).contentLength();
            } catch (S3Exception ex) {
                throw new IOException("Could not read stored file size.", ex);
            }
        }

        return Files.size(resolveLocalPath(key));
    }

    public String hash(String key) throws IOException {
        try (InputStream input = openStream(key)) {
            return sha256(input);
        }
    }

    public void delete(String key) throws IOException {
        if (key == null || key.isBlank()) {
            return;
        }

        if ("s3".equals(provider)) {
            try {
                s3.deleteObject(DeleteObjectRequest.builder()
                        .bucket(bucket)
                        .key(validateKey(key))
                        .build());
            } catch (S3Exception ex) {
                throw new IOException("Could not delete stored file.", ex);
            }
        } else {
            Files.deleteIfExists(resolveLocalPath(key));
        }
    }

    private Path resolveLocalPath(String storedPath) throws IOException {
        Path candidate = Path.of(storedPath);

        if (!candidate.isAbsolute()) {
            candidate = candidate.getNameCount() == 1
                    ? storageRoot.resolve(candidate)
                    : Path.of("").toAbsolutePath().resolve(candidate);
        }

        candidate = candidate.normalize().toAbsolutePath();
        Path legacyRoot = Path.of("uploads").toAbsolutePath().normalize();

        if (!candidate.startsWith(storageRoot)
                && !candidate.startsWith(legacyRoot)) {
            throw new IOException("Stored file path is outside the configured storage directory.");
        }

        return candidate;
    }

    private String validateKey(String key) throws IOException {
        if (key == null || key.isBlank() || key.startsWith("/")
                || Arrays.asList(key.split("/")).contains("..")) {
            throw new IOException("Invalid storage object key.");
        }
        return key;
    }

    private String getExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot >= 0 ? filename.substring(dot) : "";
    }

    private String sha256(InputStream input) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[8192];
            int read;

            while ((read = input.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }

            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is unavailable.", ex);
        }
    }

    public static String detectContentType(String extension) {
        String normalizedExtension = extension.startsWith(".")
                ? extension.substring(1) : extension;
        return switch (normalizedExtension.toLowerCase(Locale.ROOT)) {
            case "pdf" -> "application/pdf";
            case "png" -> "image/png";
            case "jpg", "jpeg" -> "image/jpeg";
            case "doc" -> "application/msword";
            case "docx" ->
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "txt" -> "text/plain";
            default -> "application/octet-stream";
        };
    }

    @PreDestroy
    public void close() {
        if (s3 != null) {
            s3.close();
        }
    }

    public record StoredFile(
            String originalName,
            String extension,
            String storedPath,
            long size,
            String sha256,
            String contentType) {
    }
}
