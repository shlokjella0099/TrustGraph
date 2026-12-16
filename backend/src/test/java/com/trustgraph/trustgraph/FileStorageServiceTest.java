package com.trustgraph.trustgraph;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

class FileStorageServiceTest {

    @TempDir
    Path tempDir;

    private FileStorageService storage;

    @BeforeEach
    void setUp() throws IOException {
        storage = new FileStorageService(
                tempDir.resolve("storage").toString(),
                "local", "", "", "", "", ""
        );
    }

    @Test
    void storesValidPdfAndCalculatesSha256() throws Exception {
        byte[] content = "%PDF-1.4\nTrustGraph test document".getBytes();

        MockMultipartFile file = new MockMultipartFile(
                "file", "sample.pdf", "application/pdf", content
        );

        FileStorageService.StoredFile stored = storage.store(file);

        assertEquals("sample.pdf", stored.originalName());
        assertEquals("pdf", stored.extension());
        assertEquals(content.length, stored.size());
        assertEquals(sha256(content), stored.sha256());
        assertTrue(Files.exists(tempDir.resolve("storage").resolve(stored.storedPath())));
    }

    @Test
    void rejectsEmptyFiles() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "empty.pdf", "application/pdf", new byte[0]
        );

        assertThrows(IllegalArgumentException.class, () -> storage.store(file));
    }

    @Test
    void rejectsUnsupportedExtensions() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "malware.exe", "application/octet-stream",
                "content".getBytes()
        );

        assertThrows(IllegalArgumentException.class, () -> storage.store(file));
    }

    @Test
    void rejectsPdfWithInvalidFileSignature() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "fake.pdf", "application/pdf",
                "This is not a PDF".getBytes()
        );

        assertThrows(IllegalArgumentException.class, () -> storage.store(file));
    }

    @Test
    void createsSnapshotWithMatchingFingerprint() throws Exception {
        byte[] content = "%PDF-1.4\nSnapshot test document".getBytes();

        MockMultipartFile file = new MockMultipartFile(
                "file", "original.pdf", "application/pdf", content
        );

        FileStorageService.StoredFile stored = storage.store(file);

        String snapshot = storage.createSnapshot(
                stored.storedPath(), 42L, 2, stored.sha256()
        );

        assertTrue(Files.exists(Path.of(snapshot)));
        assertArrayEquals(content, Files.readAllBytes(Path.of(snapshot)));
        assertEquals(stored.sha256(), storage.hash(snapshot));
    }

    @Test
    void rejectsSnapshotWhenFingerprintDoesNotMatch() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "original.pdf", "application/pdf",
                "%PDF-1.4\nOriginal".getBytes()
        );

        FileStorageService.StoredFile stored = storage.store(file);

        assertThrows(
                IOException.class,
                () -> storage.createSnapshot(
                        stored.storedPath(), 42L, 2, "incorrect-fingerprint"
                )
        );
    }

    private String sha256(byte[] content) throws Exception {
        return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(content)
        );
    }
}
