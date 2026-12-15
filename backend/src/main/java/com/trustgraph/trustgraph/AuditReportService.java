package com.trustgraph.trustgraph;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuditReportService {

    private final DocumentRepository documents;
    private final DocumentVersionRepository versions;
    private final AuditEventRepository auditEvents;
    private final VerificationRecordRepository verifications;

    private static final DateTimeFormatter FORMAT
            = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm:ss");

    public AuditReportService(
            DocumentRepository documents,
            DocumentVersionRepository versions,
            AuditEventRepository auditEvents,
            VerificationRecordRepository verifications) {

        this.documents = documents;
        this.versions = versions;
        this.auditEvents = auditEvents;
        this.verifications = verifications;
    }

    @Transactional(readOnly = true)
    public byte[] generateReport(Long documentId, Long ownerId)
            throws IOException {

        Document document = documents
                .findByIdAndOwner_Id(documentId, ownerId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Document not found."));

        List<DocumentVersion> versionList
                = versions.findByDocumentIdOrderByVersionNumberDesc(documentId);

        List<AuditEvent> eventList
                = auditEvents.findByDocumentIdOrderByEventAtDesc(documentId);

        List<VerificationRecord> verificationList
                = verifications.findByDocumentIdOrderByCheckedAtDesc(documentId);

        try (PDDocument pdf = new PDDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {

            ReportWriter writer = new ReportWriter(pdf);

            writer.heading("TRUSTGRAPH");
            writer.subtitle("DOCUMENT PROVENANCE & AUDIT REPORT");

            writer.line("Report generated: " + format(LocalDateTime.now()));
            writer.line("Document ID: " + document.getId());
            writer.line("Filename: " + document.getFilename());
            writer.line("File type: " + document.getFileType());
            writer.line("File size: " + document.getFileSize() + " bytes");
            writer.line("Created: " + format(document.getCreatedAt()));
            writer.line("Current status: " + document.getStatus());
            writer.line("Current version: "
                    + document.getCurrentVersionNumber());
            writer.line("Deleted: " + document.isDeleted());

            if (document.isDeleted()) {
                writer.line("Deleted at: "
                        + format(document.getDeletedAt()));
            }

            writer.line("Current SHA-256: "
                    + document.getSha256Hash());

            writer.section("1. VERSION HISTORY");

            if (versionList.isEmpty()) {
                writer.line("No version records found.");
            }

            for (DocumentVersion version : versionList) {
                writer.subheading(
                        "Version " + version.getVersionNumber());

                writer.line("Filename: " + version.getFilename());
                writer.line("File type: " + version.getFileType());
                writer.line("File size: " + version.getFileSize()
                        + " bytes");
                writer.line("SHA-256: " + version.getSha256Hash());
                writer.line("Uploaded: " + format(version.getUploadedAt()));
                writer.line("Uploaded by user ID: "
                        + version.getUploadedByUserId());
                writer.line("File available: "
                        + version.isFileAvailable());
            }

            writer.section("2. AUDIT TIMELINE");

            if (eventList.isEmpty()) {
                writer.line("No audit events found.");
            }

            for (AuditEvent event : eventList) {
                writer.subheading(event.getEventType());
                writer.line("Timestamp: " + format(event.getEventAt()));
                writer.line("Actor user ID: " + event.getActorUserId());
                writer.line("Description: " + event.getDescription());
            }

            writer.section("3. VERIFICATION HISTORY");

            if (verificationList.isEmpty()) {
                writer.line("No verification records found.");
            }

            for (VerificationRecord verification : verificationList) {
                writer.subheading(verification.getResult());

                writer.line("Checked at: "
                        + format(verification.getCheckedAt()));

                writer.line("Original SHA-256: "
                        + verification.getOriginalHash());

                writer.line("Observed SHA-256: "
                        + verification.getObservedHash());

                writer.line("Details: " + verification.getDetails());
            }

            writer.section("4. REPORT INTEGRITY");

            writer.line("This report contains the recorded document "
                    + "metadata, version history, audit events and "
                    + "verification records available at generation time.");

            writer.line("The report is a snapshot of stored records. "
                    + "It is not a digitally signed certificate.");

            writer.finish();

            pdf.save(output);

            return output.toByteArray();
        }
    }

    private String format(LocalDateTime dateTime) {
        return dateTime == null
                ? "Not available"
                : dateTime.format(FORMAT);
    }

    private static class ReportWriter {

        private final PDDocument pdf;

        private PDPage page;
        private PDPageContentStream stream;

        private float y;
        private int pageNumber;

        private static final float LEFT = 50;
        private static final float BOTTOM = 55;

        private final PDType1Font regular
                = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

        private final PDType1Font bold
                = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

        ReportWriter(PDDocument pdf) throws IOException {
            this.pdf = pdf;
            newPage();
        }

        private void newPage() throws IOException {

            if (stream != null) {
                stream.close();
            }

            page = new PDPage(PDRectangle.A4);
            pdf.addPage(page);

            stream = new PDPageContentStream(pdf, page);

            pageNumber++;
            y = 790;

            text("TRUSTGRAPH  |  CONFIDENTIAL AUDIT REPORT",
                    8, 25, 815, bold);

            lineAt(25, 805, 570, 805);

            y = 775;
        }

        void heading(String value) throws IOException {
            text(value, 24, LEFT, y, bold);
            y -= 32;
        }

        void subtitle(String value) throws IOException {
            text(value, 12, LEFT, y, bold);
            y -= 25;
        }

        void section(String value) throws IOException {
            ensureSpace(40);

            y -= 12;
            text(value, 13, LEFT, y, bold);
            y -= 9;

            lineAt(LEFT, y, 545, y);
            y -= 17;
        }

        void subheading(String value) throws IOException {
            ensureSpace(30);

            y -= 5;
            text(value, 10, LEFT, y, bold);
            y -= 16;
        }

        void line(String value) throws IOException {
            String safe = sanitize(value);

            float fontSize = 9;
            float maxWidth = 490;

            StringBuilder current = new StringBuilder();

            for (String word : safe.split("\\s+")) {

                String candidate = current.length() == 0
                        ? word
                        : current + " " + word;

                float width = regular.getStringWidth(candidate)
                        / 1000 * fontSize;

                if (width > maxWidth && current.length() > 0) {
                    writeLine(current.toString(), fontSize);
                    current = new StringBuilder(word);
                } else {
                    current = new StringBuilder(candidate);
                }
            }

            if (current.length() > 0) {
                writeLine(current.toString(), fontSize);
            }

            if (safe.isEmpty()) {
                y -= 12;
            }
        }

        private void writeLine(String value, float size)
                throws IOException {

            ensureSpace(18);
            text(value, size, LEFT, y, regular);
            y -= 14;
        }

        private void ensureSpace(float required) throws IOException {
            if (y - required < BOTTOM) {
                newPage();
            }
        }

        private void text(
                String value,
                float size,
                float x,
                float position,
                PDType1Font font) throws IOException {

            stream.beginText();
            stream.setFont(font, size);
            stream.newLineAtOffset(x, position);
            stream.showText(sanitize(value));
            stream.endText();
        }

        private void lineAt(
                float x1,
                float y1,
                float x2,
                float y2) throws IOException {

            stream.moveTo(x1, y1);
            stream.lineTo(x2, y2);
            stream.stroke();
        }

        private String sanitize(String value) {
            if (value == null) {
                return "Not available";
            }

            return value
                    .replaceAll("[^\\x20-\\x7E]", "?");
        }

        void finish() throws IOException {
            text("Generated by TrustGraph",
                    8, LEFT, 30, regular);

            text("Page " + pageNumber,
                    8, 520, 30, regular);

            stream.close();
            stream = null;
        }
    }
}
