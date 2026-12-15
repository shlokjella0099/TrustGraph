package com.trustgraph.trustgraph;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class FileStorageService {

    private static final long MAX_FILE_SIZE = 25L * 1024 * 1024;
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of("pdf", "png", "jpg", "jpeg", "doc", "docx", "txt");
    private final Path storageRoot;

    public FileStorageService(@Value("${trustgraph.storage.directory:uploads}") String directory) throws IOException {
        this.storageRoot = Path.of(directory).toAbsolutePath().normalize();
        Files.createDirectories(storageRoot);
    }

    public StoredFile store(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Choose a non-empty file.");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("File exceeds the 25 MB upload limit.");
        }

        String originalName = file.getOriginalFilename() == null ? "document" : file.getOriginalFilename();
        String cleanName = Path.of(originalName.replace('\\', '/')).getFileName().toString().trim();
        if (cleanName.isBlank() || cleanName.length() > 255) {
            throw new IllegalArgumentException("Invalid filename.");
        }
        int dot = cleanName.lastIndexOf('.');
        if (dot < 1 || dot == cleanName.length() - 1) {
            throw new IllegalArgumentException("File extension is missing.");
        }
        String extension = cleanName.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("Unsupported file type. Allowed: PDF, PNG, JPG, DOC, DOCX and TXT.");
        }

        validateFileContent(file, extension);

        String storageName = UUID.randomUUID() + "." + extension;
        Path destination = storageRoot.resolve(storageName).normalize();
        if (!destination.startsWith(storageRoot)) {
            throw new IllegalArgumentException("Invalid storage path.");
        }
        try (InputStream input = file.getInputStream()) {
            Files.copy(input, destination);
        }
        String hash;
        try (InputStream input = Files.newInputStream(destination)) {
            hash = sha256(input);
        }
        return new StoredFile(cleanName, extension, storageName, Files.size(destination), hash, detectContentType(extension));
    }

    private void validateFileContent(MultipartFile file, String extension) throws IOException {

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
                        "File contents do not match the selected file type."
                );
            }
            return;
        }

        byte[] expected = switch (extension) {
            case "pdf" ->
                new byte[]{'%', 'P', 'D', 'F', '-'};
            case "png" ->
                new byte[]{
                    (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
                };
            case "jpg", "jpeg" ->
                new byte[]{
                    (byte) 0xFF, (byte) 0xD8, (byte) 0xFF
                };
            case "doc" ->
                new byte[]{
                    (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0,
                    (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
                };
            default ->
                null;
        };

        if (expected == null) {
            return;
        }

        try (InputStream input = file.getInputStream()) {
            byte[] actual = input.readNBytes(expected.length);

            if (!Arrays.equals(expected, actual)) {
                throw new IllegalArgumentException(
                        "File contents do not match the selected file type."
                );
            }
        }
    }

    public Path resolveStoredPath(String storedPath) throws IOException {
        Path candidate = Path.of(storedPath);
        // New records store only the generated storage key. Older rows store uploads/original-name.
        if (!candidate.isAbsolute()) {
            candidate = candidate.getNameCount() == 1
                    ? storageRoot.resolve(candidate)
                    : Path.of("").toAbsolutePath().resolve(candidate);
        }
        candidate = candidate.normalize().toAbsolutePath();
        Path normalizedRoot = storageRoot.toAbsolutePath().normalize();
        Path legacyRoot = Path.of("uploads").toAbsolutePath().normalize();
        if (!candidate.startsWith(normalizedRoot) && !candidate.startsWith(legacyRoot)) {
            throw new IOException("Stored file path is outside the configured storage directory.");
        }
        return candidate;
    }

    public String createSnapshot(String sourceFilePath, Long documentId,
            Integer versionNumber, String expectedHash) throws IOException {

        Path source = resolveStoredPath(sourceFilePath);

        if (!Files.isRegularFile(source)) {
            throw new IOException("Source file is unavailable.");
        }

        String actualHash = hash(source);

        if (!actualHash.equalsIgnoreCase(expectedHash)) {
            throw new IOException("Source file hash does not match the recorded fingerprint.");
        }

        Path snapshotDirectory = storageRoot
                .resolve("versions")
                .resolve(String.valueOf(documentId))
                .normalize();

        if (!snapshotDirectory.startsWith(storageRoot)) {
            throw new IOException("Invalid snapshot directory.");
        }

        Files.createDirectories(snapshotDirectory);

        String snapshotName = "v" + versionNumber + "-" + UUID.randomUUID()
                + getExtension(source.getFileName().toString());

        Path snapshot = snapshotDirectory.resolve(snapshotName).normalize();

        if (!snapshot.startsWith(snapshotDirectory)) {
            throw new IOException("Invalid snapshot path.");
        }

        Files.copy(source, snapshot);

        String snapshotHash = hash(snapshot);

        if (!snapshotHash.equalsIgnoreCase(expectedHash)) {
            Files.deleteIfExists(snapshot);
            throw new IOException("Snapshot integrity verification failed.");
        }

        return snapshot.toAbsolutePath().normalize().toString();
    }

    private String getExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot >= 0 ? filename.substring(dot) : "";
    }

    public String hash(Path path) throws IOException {
        try (InputStream input = Files.newInputStream(path)) {
            return sha256(input);
        }
    }

    public void delete(String storedPath) throws IOException {
        if (storedPath == null || storedPath.isBlank()) {
            return;
        }
        Files.deleteIfExists(resolveStoredPath(storedPath));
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
        return switch (extension.toLowerCase(Locale.ROOT)) {
            case "pdf" ->
                "application/pdf";
            case "png" ->
                "image/png";
            case "jpg", "jpeg" ->
                "image/jpeg";
            case "doc" ->
                "application/msword";
            case "docx" ->
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "txt" ->
                "text/plain";
            default ->
                "application/octet-stream";
        };
    }

    public record StoredFile(String originalName, String extension, String storedPath, long size, String sha256, String contentType) {}
}
