package com.trustgraph.trustgraph;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.ObjectMapper;

@Service
public class InvestigationReportService {

    private final InvestigationService investigations;
    private final ObjectMapper mapper;

    private static final DateTimeFormatter FORMAT
            = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm:ss");

    public InvestigationReportService(
            InvestigationService investigations,
            ObjectMapper mapper) {
        this.investigations = investigations;
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public byte[] generateReport(Long id, Long ownerId)
            throws IOException {

        InvestigationRecord record
                = investigations.get(id, ownerId);

        Map<String, Object> result
                = mapper.readValue(
                        record.getResultJson(),
                        mapper.getTypeFactory()
                                .constructMapType(
                                        Map.class,
                                        String.class,
                                        Object.class));

        try (
                PDDocument pdf = new PDDocument(); ByteArrayOutputStream output
                = new ByteArrayOutputStream()) {
            ReportWriter writer = new ReportWriter(pdf);

            writer.heading("TRUSTGRAPH");
            writer.subtitle("AI INVESTIGATION REPORT");

            writer.line("Report generated: " + format(LocalDateTime.now()));
            writer.line("Investigation ID: " + record.getId());
            writer.line("Investigation type: "
                    + record.getInvestigationType());
            writer.line("Investigation date: "
                    + format(record.getCreatedAt()));

            writer.section("1. DOCUMENT INFORMATION");
            writer.line("Primary document: "
                    + record.getPrimaryDocument().getFilename());

            if (record.getSecondaryDocument() != null) {
                writer.line("Secondary document: "
                        + record.getSecondaryDocument().getFilename());
            }

            writer.section("2. INVESTIGATION SUMMARY");

            writer.line("Investigation type: "
                    + record.getInvestigationType());

            writer.line("Risk score: "
                    + value(record.getRiskScore()));

            writer.line("Risk level: "
                    + value(record.getRiskLevel()));

            if ("ANALYSIS".equals(record.getInvestigationType())) {
                writeAnalysis(writer, result);
            } else if ("COMPARISON".equals(
                    record.getInvestigationType())) {
                writeComparison(writer, result);
            } else {
                writer.line("Unknown investigation type.");
            }

            writer.section("3. REPORT INTEGRITY");
            writer.line("This report was generated from the saved "
                    + "investigation result.");
            writer.line("No new AI analysis was performed during export.");
            writer.line("This report is not a digitally signed certificate.");

            writer.finish();
            pdf.save(output);

            return output.toByteArray();
        }
    }

    private void writeAnalysis(
            ReportWriter writer,
            Map<String, Object> result) throws IOException {

        writer.section("4. ANALYSIS FINDINGS");

        writeValue(writer, "Risk assessment",
                result.get("riskAssessment"));

        writer.section("5. EVIDENCE INTELLIGENCE");

        Object evidenceObject = result.get("evidenceCorrelation");

        if (evidenceObject instanceof Map<?, ?> evidence) {

            writer.line("Total findings: "
                    + value(evidence.get("findingCount")));

            writer.line("Evidence groups: "
                    + value(evidence.get("groupCount")));

            writer.line("Independent evidence: "
                    + value(evidence.get("independentEvidenceCount")));

            writer.subheading("Prioritized findings");

            writeCollection(writer,
                    evidence.get("prioritizedFindings"));

            writer.subheading("Evidence correlations");

            writeCollection(writer,
                    evidence.get("correlations"));

            writer.subheading("Evidence groups");

            writeCollection(writer,
                    evidence.get("groups"));

            writer.subheading("Limitations");

            writeCollection(writer,
                    evidence.get("limitations"));

        } else {
            writer.line("Evidence correlation data unavailable.");
        }

        writer.section("6. ADDITIONAL ANALYSIS RESULTS");

        for (Map.Entry<String, Object> entry : result.entrySet()) {
            if (!"evidenceCorrelation".equals(entry.getKey())
                    && !"riskAssessment".equals(entry.getKey())) {
                writeValue(writer, entry.getKey(), entry.getValue());
            }
        }
    }

    private void writeComparison(
            ReportWriter writer,
            Map<String, Object> result) throws IOException {

        writer.section("4. COMPARISON RESULTS");

        for (Map.Entry<String, Object> entry : result.entrySet()) {
            writeValue(writer, entry.getKey(), entry.getValue());
        }
    }

    private void writeCollection(
            ReportWriter writer,
            Object value) throws IOException {

        if (value instanceof List<?> items) {
            if (items.isEmpty()) {
                writer.line("No records available.");
                return;
            }

            for (Object item : items) {
                writeValue(writer, "Finding", item);
            }
        } else {
            writer.line(value(value));
        }
    }

    private void writeValue(
            ReportWriter writer,
            String label,
            Object value) throws IOException {

        if (value instanceof Map<?, ?> map) {
            writer.subheading(label);

            for (Map.Entry<?, ?> entry : map.entrySet()) {
                writeValue(
                        writer,
                        String.valueOf(entry.getKey()),
                        entry.getValue());
            }
        } else if (value instanceof List<?> list) {
            writer.subheading(label);
            writeCollection(writer, list);
        } else {
            writer.line(label + ": " + value(value));
        }
    }

    private String value(Object value) {
        return value == null
                ? "Not available"
                : String.valueOf(value);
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

            text("TRUSTGRAPH | CONFIDENTIAL INVESTIGATION REPORT",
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

        private void writeLine(
                String value,
                float size) throws IOException {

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

            return value.replaceAll("[^\\x20-\\x7E]", "?");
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
