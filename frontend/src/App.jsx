import "./App.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "./api";
import { renderAsync } from "docx-preview";
import { useAuth } from "./AuthGate";

function formatSize(bytes) {
  if (bytes == null) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function errorMessage(error, fallback) {
  return (
    error?.response?.data?.message || error?.response?.data?.error || fallback
  );
}

function App() {
  const { user, logout } = useAuth();
  const fileInput = useRef(null);
  const versionFileInputs = useRef({});
  const reportRef = useRef(null);
  const docxPreviewRef = useRef(null);
  const integrityRef = useRef(null);
  const skipIntegrityScroll = useRef(false);

  const [documents, setDocuments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [versionUploadingId, setVersionUploadingId] = useState(null);
  const [downloadingVersionId, setDownloadingVersionId] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [selectionScrollKey, setSelectionScrollKey] = useState(0);
  const [verification, setVerification] = useState(null);
  const [history, setHistory] = useState([]);
  const [investigationHistory, setInvestigationHistory] = useState([]);
  const [investigationHistoryLoading, setInvestigationHistoryLoading] =
    useState(false);
  const [selectedInvestigation, setSelectedInvestigation] = useState(null);
  const [investigationIntelligence, setInvestigationIntelligence] =
    useState(null);
  const [intelligenceLoading, setIntelligenceLoading] = useState(false);
  const [provenance, setProvenance] = useState([]);
  const [provenanceLoading, setProvenanceLoading] = useState(false);
  const [reportDownloading, setReportDownloading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [analysis, setAnalysis] = useState(null);
  const [originalImagePreview, setOriginalImagePreview] = useState(null);
  const [docxPreviewOpen, setDocxPreviewOpen] = useState(false);
  const [docxPreviewLoading, setDocxPreviewLoading] = useState(false);
  const [docxPreviewBlob, setDocxPreviewBlob] = useState(null);
  const [docxPreviewFilename, setDocxPreviewFilename] = useState("");
  const [analyzingId, setAnalyzingId] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    if (analysis) {
      reportRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [analysis]);

  useEffect(() => {
    if (selectedDocument) {
      if (skipIntegrityScroll.current) {
        skipIntegrityScroll.current = false;
        return;
      }

      requestAnimationFrame(() => {
        integrityRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, [selectedDocument, selectionScrollKey]);
  useEffect(() => {
    if (!docxPreviewOpen || !docxPreviewBlob || !docxPreviewRef.current) {
      return;
    }

    setDocxPreviewLoading(true);
    docxPreviewRef.current.innerHTML = "";

    renderAsync(docxPreviewBlob, docxPreviewRef.current, undefined, {
      className: "docx-preview",
      inWrapper: true,
      renderAltChunks: false,
    })
      .catch(() => {
        setPageError("Could not render this DOCX document.");
      })
      .finally(() => {
        setDocxPreviewLoading(false);
      });
  }, [docxPreviewOpen, docxPreviewBlob]);

  const loadDocuments = useCallback(async () => {
    setPageError("");
    try {
      const response = await api.get("/api/documents");
      setDocuments(response.data);
    } catch (error) {
      setPageError(
        errorMessage(error, "Could not connect to TrustGraph backend."),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);
  const loadInvestigationHistory = useCallback(async () => {
    setInvestigationHistoryLoading(true);

    try {
      const response = await api.get("/api/investigations");
      setInvestigationHistory(response.data);
    } catch (error) {
      setPageError(
        errorMessage(error, "Could not load investigation history."),
      );
    } finally {
      setInvestigationHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvestigationHistory();
  }, [loadInvestigationHistory]);

  const loadInvestigationIntelligence = useCallback(async () => {
    setIntelligenceLoading(true);
    try {
      const response = await api.get("/api/investigations/intelligence");
      setInvestigationIntelligence(response.data);
    } catch {
      setInvestigationIntelligence(null);
    } finally {
      setIntelligenceLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvestigationIntelligence();
  }, [loadInvestigationIntelligence]);

  const handleOpenInvestigation = async (id) => {
    setPageError("");
    setSelectedInvestigation(null);
    setAnalysis(null);
    setComparison(null);

    try {
      const response = await api.get(`/api/investigations/${id}`);
      const investigation = response.data;

      setSelectedInvestigation(investigation);

      if (investigation.investigationType === "ANALYSIS") {
        setAnalysis(investigation.result);
      } else if (investigation.investigationType === "COMPARISON") {
        setComparison(investigation.result);
      }

      setNotice(
        `Opened saved ${investigation.investigationType.toLowerCase()} investigation.`,
      );

      requestAnimationFrame(() => {
        reportRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch (error) {
      setPageError(errorMessage(error, "Could not open this investigation."));
    }
  };

  const handleDownloadInvestigation = async (id) => {
    setPageError("");
    setNotice("");

    try {
      const response = await api.get(`/api/investigations/${id}/report`, {
        responseType: "blob",
      });

      const pdfUrl = window.URL.createObjectURL(
        new Blob([response.data], {
          type: "application/pdf",
        }),
      );

      const link = document.createElement("a");
      link.href = pdfUrl;
      link.download = `TrustGraph-Investigation-${id}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(pdfUrl);

      setNotice(`Investigation ${id} PDF downloaded successfully.`);
    } catch (error) {
      setPageError(
        errorMessage(error, "Could not download investigation report."),
      );
    }
  };

  const stats = useMemo(
    () => ({
      total: documents.length,
      verified: documents.filter((item) => item.status === "VERIFIED").length,
      modified: documents.filter((item) => item.status === "MODIFIED").length,
      missing: documents.filter((item) => item.status === "MISSING").length,
    }),
    [documents],
  );

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    setUploadError("");
    setNotice("");

    try {
      const response = await api.post("/api/documents/upload", formData);
      setDocuments((current) => [response.data, ...current]);
      skipIntegrityScroll.current = true;
      setSelectedDocument(response.data);
      setVerification(null);
      setHistory([]);
      setNotice("Document uploaded and its SHA-256 fingerprint recorded.");
    } catch (error) {
      setUploadError(errorMessage(error, "Upload failed. Please try again."));
    } finally {
      setUploading(false);
    }
  };
  const handleVersionUpload = async (doc, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setVersionUploadingId(doc.id);
    setPageError("");
    setNotice("");

    try {
      const response = await api.post(
        `/api/documents/${doc.id}/versions`,
        formData,
      );

      setDocuments((current) =>
        current.map((item) => (item.id === doc.id ? response.data : item)),
      );

      if (selectedDocument?.id === doc.id) {
        setSelectedDocument(response.data);
        setVerification(null);
        setHistory([]);
        setProvenanceLoading(true);

        try {
          const provenanceResponse = await api.get(
            `/api/documents/${doc.id}/provenance`,
          );
          setProvenance(provenanceResponse.data);
        } catch {
          setProvenance([]);
        } finally {
          setProvenanceLoading(false);
        }
      }

      setNotice(`New version uploaded successfully for ${doc.filename}.`);
    } catch (error) {
      setPageError(
        errorMessage(error, "New version upload failed. Please try again."),
      );
    } finally {
      setVersionUploadingId(null);
    }
  };

  const handleVersionDownload = async (docId, event) => {
    const versionNumber = event.versionNumber;
    const downloadId = `${docId}-${versionNumber}`;

    setDownloadingVersionId(downloadId);
    setPageError("");
    setNotice("");

    try {
      const response = await api.get(
        `/api/documents/${docId}/versions/${versionNumber}/download`,
        { responseType: "blob" },
      );

      const blobUrl = window.URL.createObjectURL(
        new Blob([response.data], {
          type: response.headers["content-type"] || "application/octet-stream",
        }),
      );

      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = event.filename || `document-version-${versionNumber}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);

      setNotice(
        `Version ${versionNumber} downloaded. Its SHA-256 fingerprint was verified by the server.`,
      );
    } catch (error) {
      setPageError(
        errorMessage(error, `Could not download Version ${versionNumber}.`),
      );
    } finally {
      setDownloadingVersionId(null);
    }
  };

  const handleVerify = async (doc) => {
    setVerifyingId(doc.id);
    setPageError("");
    setNotice("");

    try {
      const response = await api.post(`/api/documents/${doc.id}/verify`);
      setVerification(response.data);

      const [documentResponse, historyResponse, provenanceResponse] =
        await Promise.all([
          api.get(`/api/documents/${doc.id}`),
          api.get(`/api/documents/${doc.id}/history`),
          api.get(`/api/documents/${doc.id}/provenance`),
        ]);

      setDocuments((current) =>
        current.map((item) =>
          item.id === doc.id ? documentResponse.data : item,
        ),
      );
      setSelectedDocument(documentResponse.data);
      setHistory(historyResponse.data);
      setProvenance(provenanceResponse.data);
      setNotice(`Verification completed: ${response.data.status}.`);
    } catch (error) {
      setPageError(errorMessage(error, "Verification could not be completed."));
    } finally {
      setVerifyingId(null);
    }
  };

  const handleAnalyze = async (doc) => {
    setAnalyzingId(doc.id);
    setAnalysis(null);
    setOriginalImagePreview(null);
    setPageError("");

    try {
      const response = await api.post(
        `/api/intelligence/documents/${doc.id}/analyze`,
      );

      setAnalysis(response.data);

      const isImage = Boolean(response.data.visualForensics);

      if (isImage) {
        const previewResponse = await api.get(doc.previewUrl, {
          responseType: "blob",
        });

        const previewUrl = URL.createObjectURL(previewResponse.data);
        setOriginalImagePreview(previewUrl);
      }

      setNotice(`Document intelligence completed for ${doc.filename}.`);
    } catch (error) {
      setPageError(
        errorMessage(
          error,
          "Document analysis failed. Ensure the Python intelligence service is running.",
        ),
      );
    } finally {
      setAnalyzingId(null);
    }
  };

  const toggleCompare = (id) => {
    setCompareIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : current.length < 2
          ? [...current, id]
          : [current[1], id],
    );
    setComparison(null);
  };

  const handleCompare = async () => {
    if (compareIds.length !== 2) return;

    setComparing(true);
    setComparison(null);
    setPageError("");

    try {
      const response = await api.post("/api/intelligence/compare", null, {
        params: {
          firstDocumentId: compareIds[0],
          secondDocumentId: compareIds[1],
        },
      });
      console.log(
        "TRUSTGRAPH COMPARISON RESPONSE:",
        JSON.stringify(response.data, null, 2),
      );
      setComparison(response.data);
    } catch (error) {
      setPageError(errorMessage(error, "Document comparison failed."));
    } finally {
      setComparing(false);
    }
  };

  const handleSelect = async (doc) => {
    setSelectedDocument(doc);
    setSelectionScrollKey((current) => current + 1);
    setVerification(null);
    setPageError("");
    setProvenance([]);
    setProvenanceLoading(true);

    try {
      const [historyResponse, provenanceResponse] = await Promise.all([
        api.get(`/api/documents/${doc.id}/history`),
        api.get(`/api/documents/${doc.id}/provenance`),
      ]);

      setHistory(historyResponse.data);
      setProvenance(provenanceResponse.data);
    } catch (error) {
      setHistory([]);
      setProvenance([]);
      setPageError(errorMessage(error, "Could not load document provenance."));
    } finally {
      setProvenanceLoading(false);
    }
  };
  const handleDownloadAuditReport = async (doc) => {
    setReportDownloading(true);
    setPageError("");

    try {
      const response = await api.get(`/api/documents/${doc.id}/audit-report`, {
        responseType: "blob",
      });

      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: "application/pdf" }),
      );

      const link = document.createElement("a");
      link.href = url;
      link.download = `trustgraph-audit-${doc.id}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);

      setNotice("Audit report downloaded successfully.");
    } catch (error) {
      setPageError(errorMessage(error, "Could not download the audit report."));
    } finally {
      setReportDownloading(false);
    }
  };

  const handleDelete = async (doc) => {
    if (
      !window.confirm(`Delete "${doc.filename}" and its verification history?`)
    ) {
      return;
    }

    setDeletingId(doc.id);
    setPageError("");

    try {
      await api.delete(`/api/documents/${doc.id}`);
      setDocuments((current) => current.filter((item) => item.id !== doc.id));

      if (selectedDocument?.id === doc.id) {
        setSelectedDocument(null);
        setVerification(null);
        setHistory([]);
        setProvenance([]);
        setProvenanceLoading(false);
      }

      setNotice("Document deleted.");
    } catch (error) {
      setPageError(errorMessage(error, "Delete failed."));
    } finally {
      setDeletingId(null);
    }
  };

  const openFile = async (doc, download = false) => {
    const path = download ? doc.downloadUrl : doc.previewUrl;
    const isDocx = /\.docx$/i.test(doc.filename || "");
    const previewWindow =
      download || isDocx ? null : window.open("about:blank", "_blank");

    if (previewWindow) {
      previewWindow.opener = null;
    }

    try {
      const response = await api.get(path, {
        responseType: "blob",
      });
      if (!download && isDocx) {
        setDocxPreviewBlob(response.data);
        setDocxPreviewFilename(doc.filename || "Document");
        setDocxPreviewOpen(true);
        setDocxPreviewLoading(false);
        return;
      }

      const fileUrl = URL.createObjectURL(response.data);

      if (download) {
        const link = document.createElement("a");
        link.href = fileUrl;
        link.download = doc.filename || "document";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else if (previewWindow) {
        previewWindow.location.href = fileUrl;
      }

      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
    } catch (error) {
      previewWindow?.close();
      setPageError(errorMessage(error, "Could not open this document."));
    }
  };

  const comparisonChanges = useMemo(() => {
    if (!comparison?.diff) {
      return { added: [], removed: [] };
    }

    return comparison.diff.reduce(
      (result, line) => {
        if (
          line.startsWith("+++") ||
          line.startsWith("---") ||
          line.startsWith("@@")
        ) {
          return result;
        }

        if (line.startsWith("+")) {
          const content = line.slice(1).trim();
          if (content) result.added.push(content);
        }

        if (line.startsWith("-")) {
          const content = line.slice(1).trim();
          if (content) result.removed.push(content);
        }

        return result;
      },
      { added: [], removed: [] },
    );
  }, [comparison]);

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">
          <div className="logo-mark">
            <svg
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M24 4L41 11V23C41 34 34 41 24 45C14 41 7 34 7 23V11L24 4Z"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <path
                d="M16 24L22 30L33 18"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <span>
            TrustGraph<span className="logo-dot">.</span>
          </span>
        </div>

        <nav aria-label="Main navigation">
          <a href="#dashboard">Dashboard</a>
          <a href="#documents">Documents</a>
          <a href="#integrity">Integrity</a>
        </nav>

        <div className="account-controls">
          <span className="connection-pill">
            <i /> {user?.name || user?.email}
          </span>

          <button className="logout-button" onClick={logout} type="button">
            Log out
          </button>
        </div>
      </header>

      <main className="dashboard" id="dashboard">
        <section className="hero">
          <div>
            <p className="tag">DOCUMENT INTEGRITY PLATFORM</p>
            <h1>
              Know what
              <br />
              you can trust.
            </h1>
            <p className="description">
              Preserve document fingerprints, verify file integrity, and keep a
              traceable history of every check.
            </p>

            <input
              ref={fileInput}
              type="file"
              onChange={handleUpload}
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt"
              hidden
            />

            <button
              className="upload-button"
              onClick={() => fileInput.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Uploading document…" : "＋ Upload Document"}
            </button>

            <p className="upload-hint">
              PDF, PNG, JPG, DOC, DOCX or TXT · Maximum 25 MB
            </p>

            {uploadError && <div className="upload-error">{uploadError}</div>}
          </div>

          <div className="trust-card">
            <p>INTEGRITY OVERVIEW</p>
            <div className="score">{stats.total}</div>
            <span>Documents tracked in this workspace</span>
            <div className="trust-card-foot">
              <span>SHA-256 fingerprinting</span>
              <span className="live-dot" />
            </div>
          </div>
        </section>

        {notice && <div className="notice-banner">{notice}</div>}
        {pageError && (
          <div className="upload-error page-error">{pageError}</div>
        )}

        <section className="stats">
          <div className="stat-card">
            <span>Documents Uploaded</span>
            <strong>{stats.total}</strong>
            <small>Total records stored</small>
          </div>

          <div className="stat-card">
            <span>Integrity Verified</span>
            <strong>{stats.verified}</strong>
            <small>Current bytes match upload fingerprint</small>
          </div>

          <div className="stat-card">
            <span>Potentially Modified</span>
            <strong>{stats.modified + stats.missing}</strong>
            <small>
              {stats.modified} changed · {stats.missing} missing
            </small>
          </div>
        </section>

        <section className="cross-intelligence-panel">
          <div className="section-header">
            <div>
              <p className="tag">ADVANCED ANALYTICS</p>
              <h2>Cross-Document Intelligence</h2>
              <p className="muted-copy">
                Patterns and risk indicators aggregated from your saved
                investigations.
              </p>
            </div>
            <button
              className="secondary-button"
              onClick={loadInvestigationIntelligence}
              disabled={intelligenceLoading}
            >
              {intelligenceLoading ? "Refreshing..." : "Refresh insights"}
            </button>
          </div>

          {!investigationIntelligence ? (
            <div className="empty-state">
              <p>
                {intelligenceLoading
                  ? "Building cross-document insights..."
                  : "Cross-document intelligence is currently unavailable."}
              </p>
            </div>
          ) : (
            <>
              <div className="cross-intelligence-metrics">
                <article>
                  <span>Total investigations</span>
                  <strong>
                    {investigationIntelligence.totalInvestigations}
                  </strong>
                </article>
                <article>
                  <span>Unique analyzed documents</span>
                  <strong>{investigationIntelligence.analyzedDocuments}</strong>
                </article>
                <article>
                  <span>Average risk indicator</span>
                  <strong>{investigationIntelligence.averageRiskScore}</strong>
                  <small>Out of 100 · scored documents only</small>
                </article>
                <article>
                  <span>Recurring evidence patterns</span>
                  <strong>
                    {investigationIntelligence.recurringFindings.length}
                  </strong>
                </article>
              </div>

              <div className="cross-intelligence-grid">
                <article className="cross-intelligence-card">
                  <h3>Risk distribution</h3>
                  {Object.entries(
                    investigationIntelligence.riskDistribution,
                  ).map(([level, count]) => {
                    const total = Math.max(
                      1,
                      investigationIntelligence.analyzedDocuments,
                    );
                    const percentage = Math.round((count / total) * 100);
                    return (
                      <div className="intelligence-bar-row" key={level}>
                        <div>
                          <span>{level}</span>
                          <strong>{count}</strong>
                        </div>
                        <div className="intelligence-bar-track">
                          <span style={{ width: `${percentage}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </article>

                <article className="cross-intelligence-card">
                  <h3>Highest-risk documents</h3>
                  {investigationIntelligence.highestRiskDocuments.length ===
                  0 ? (
                    <p className="muted-copy">
                      No scored documents available yet.
                    </p>
                  ) : (
                    <>
                      {investigationIntelligence.highestRiskDocuments.every(
                        (item) => Number(item.riskScore) === 0,
                      ) && (
                        <p className="muted-copy">
                          All documents currently shown have a 0/100 risk
                          indicator. A zero score is not proof of authenticity.
                        </p>
                      )}
                      <div className="intelligence-record-list">
                        {investigationIntelligence.highestRiskDocuments.map(
                          (item) => (
                            <div key={item.documentId}>
                              <strong>{item.filename}</strong>
                              <span>
                                {item.riskLevel || "UNASSESSED"} ·{" "}
                                {item.riskScore}/100
                              </span>
                            </div>
                          ),
                        )}
                      </div>
                    </>
                  )}
                </article>

                <article className="cross-intelligence-card">
                  <h3>Recurring evidence patterns</h3>
                  {investigationIntelligence.recurringFindings.length === 0 ? (
                    <p className="muted-copy">
                      No findings currently recur across multiple analyzed
                      documents.
                    </p>
                  ) : (
                    <div className="intelligence-record-list">
                      {investigationIntelligence.recurringFindings.map(
                        (item) => (
                          <div key={item.code}>
                            <strong>{item.code}</strong>
                            <span>
                              Appears in {item.documentCount} distinct documents
                            </span>
                            <p>{item.message}</p>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </article>

                <article className="cross-intelligence-card">
                  <h3>Investigation activity</h3>
                  {investigationIntelligence.activityTrend.length === 0 ? (
                    <p className="muted-copy">
                      No investigation activity recorded yet.
                    </p>
                  ) : (
                    <div className="intelligence-record-list">
                      {investigationIntelligence.activityTrend
                        .slice(-10)
                        .map((item) => (
                          <div key={item.date}>
                            <strong>{item.date}</strong>
                            <span>
                              {item.count}{" "}
                              {item.count === 1
                                ? "investigation"
                                : "investigations"}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </article>
              </div>

              <article className="cross-intelligence-card intelligence-recommendations">
                <h3>Recommended investigation actions</h3>
                <ul>
                  {investigationIntelligence.recommendations.map(
                    (item, index) => (
                      <li key={index}>{item}</li>
                    ),
                  )}
                </ul>
              </article>

              <p className="intelligence-disclaimer">
                {investigationIntelligence.interpretationNote}
              </p>
            </>
          )}
        </section>

        <section className="recent investigation-history" id="investigations">
          <div className="section-header">
            <div>
              <p className="tag">SAVED AI WORK</p>
              <h2>Investigation History</h2>
            </div>
            <span>{investigationHistory.length} investigations</span>
          </div>

          {investigationHistoryLoading ? (
            <div className="empty-state">
              <p>Loading investigation history…</p>
            </div>
          ) : investigationHistory.length === 0 ? (
            <div className="empty-state">
              <h3>No saved investigations yet</h3>
              <p>AI analyses and document comparisons will appear here.</p>
            </div>
          ) : (
            <div className="document-list">
              {investigationHistory.map((item) => (
                <article className="document-item" key={item.id}>
                  <div className="document-info">
                    <span className="document-type">
                      {item.investigationType === "ANALYSIS"
                        ? "AI ANALYSIS"
                        : "DOCUMENT COMPARISON"}
                    </span>
                    <h3>{item.primaryFilename || "Primary document"}</h3>
                    {item.secondaryFilename && (
                      <p>Compared with: {item.secondaryFilename}</p>
                    )}
                    <p>
                      {item.createdAt
                        ? new Date(item.createdAt).toLocaleString()
                        : "Date unavailable"}
                    </p>
                  </div>

                  <div className="document-actions">
                    {item.riskLevel && (
                      <span
                        className={`status-badge status-${item.riskLevel.toLowerCase()}`}
                      >
                        {item.riskLevel} RISK
                      </span>
                    )}
                    <button
                      className="secondary-button"
                      onClick={() => handleOpenInvestigation(item.id)}
                    >
                      Open Investigation
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => handleDownloadInvestigation(item.id)}
                    >
                      Download PDF
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="recent" id="documents">
          <div className="section-header">
            <div>
              <p className="tag">YOUR WORKSPACE</p>
              <h2>Document library</h2>
            </div>
            <span>{documents.length} records</span>
          </div>

          {loading ? (
            <div className="empty-state">
              <p>Loading document library…</p>
            </div>
          ) : documents.length === 0 ? (
            <div className="empty-state">
              <h3>No documents uploaded yet</h3>
              <p>
                Upload a document to create its first integrity fingerprint.
              </p>
            </div>
          ) : (
            <div className="document-list">
              {documents.map((doc) => (
                <article
                  className={`document-item ${
                    selectedDocument?.id === doc.id ? "document-selected" : ""
                  }`}
                  key={doc.id}
                >
                  <div className="document-main">
                    <div className="file-icon">
                      {doc.filename
                        ?.split(".")
                        .pop()
                        ?.toUpperCase()
                        .slice(0, 4) || "FILE"}
                    </div>

                    <div className="document-title">
                      <strong>{doc.filename}</strong>
                      <span>
                        {doc.fileType || "Unknown type"} ·{" "}
                        {formatSize(doc.fileSize)}
                      </span>

                      <span className="document-date">
                        Uploaded:{" "}
                        {doc.createdAt
                          ? new Date(doc.createdAt).toLocaleString()
                          : "Date unavailable"}
                      </span>
                    </div>

                    <span
                      className={`status-chip status-${(doc.status || "uploaded").toLowerCase()}`}
                    >
                      {doc.status || "UPLOADED"}
                    </span>
                  </div>

                  <div className="hash-line">
                    <span>SHA-256</span>
                    <code>{doc.sha256Hash}</code>
                  </div>

                  <div className="document-actions">
                    <input
                      ref={(element) => {
                        versionFileInputs.current[doc.id] = element;
                      }}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt"
                      hidden
                      onChange={(event) => handleVersionUpload(doc, event)}
                    />

                    <button
                      className="secondary-button"
                      onClick={() => versionFileInputs.current[doc.id]?.click()}
                      disabled={versionUploadingId === doc.id}
                    >
                      {versionUploadingId === doc.id
                        ? "Uploading version…"
                        : "Upload New Version"}
                    </button>
                    <button
                      onClick={() => handleVerify(doc)}
                      disabled={verifyingId === doc.id}
                    >
                      {verifyingId === doc.id
                        ? "Verifying…"
                        : "Verify integrity"}
                    </button>

                    <button
                      className="secondary-button"
                      onClick={() => handleSelect(doc)}
                    >
                      Details / history
                    </button>

                    <button
                      className="secondary-button"
                      onClick={() => handleAnalyze(doc)}
                      disabled={analyzingId === doc.id}
                    >
                      {analyzingId === doc.id
                        ? "Analyzing…"
                        : "Analyze document"}
                    </button>

                    <label className="compare-choice">
                      <input
                        type="checkbox"
                        checked={compareIds.includes(doc.id)}
                        onChange={() => toggleCompare(doc.id)}
                      />{" "}
                      Compare
                    </label>

                    <button
                      className="secondary-button"
                      onClick={() => openFile(doc)}
                    >
                      Preview
                    </button>

                    <button
                      className="secondary-button"
                      onClick={() => openFile(doc, true)}
                    >
                      Download
                    </button>

                    <button
                      className="danger-button"
                      onClick={() => handleDelete(doc)}
                      disabled={deletingId === doc.id}
                    >
                      {deletingId === doc.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="compare-toolbar">
            <span>
              {compareIds.length}/2 documents selected for text comparison
            </span>
            <button
              className="upload-button"
              onClick={handleCompare}
              disabled={compareIds.length !== 2 || comparing}
            >
              {comparing ? "Comparing…" : "Compare selected documents"}
            </button>
          </div>
        </section>

        {comparison && (
          <section className="details-panel intelligence-panel">
            <p className="tag">TEXT COMPARISON REPORT</p>
            <h2>
              {comparison.firstFilename} vs {comparison.secondFilename}
            </h2>

            {comparison.structuredComparison?.documentType ===
              "travel_document" && (
              <section className="structured-field-comparison structured-comparison">
                <p className="tag">STRUCTURED FIELD COMPARISON</p>
                <h3>Travel document details</h3>
                <p className="muted-copy">
                  Extracted fields are compared individually to identify
                  matching and differing information.
                </p>

                <div className="structured-table-wrapper">
                  <table className="structured-table">
                    <thead>
                      <tr>
                        <th>Field</th>
                        <th>First document</th>
                        <th>Second document</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {comparison.structuredComparison.fields?.map((field) => (
                        <tr key={field.field}>
                          <td>{field.label}</td>
                          <td>{field.firstValue || "Not found"}</td>
                          <td>{field.secondValue || "Not found"}</td>
                          <td>
                            <span
                              className={`field-status status-${field.status?.toLowerCase()}`}
                            >
                              {field.status?.replace("_", " ")}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="muted-copy">
                  Different values indicate extracted content differences, not
                  proof of tampering. NOT FOUND means a field could not be
                  reliably extracted.
                </p>
              </section>
            )}

            <div className="comparison-overview">
              <div className="comparison-score">
                <span className="comparison-score-label">Text similarity</span>
                <div className="comparison-score-value">
                  {comparison.summary.similarityPercent}%
                </div>

                <div
                  className="comparison-score-track"
                  role="img"
                  aria-label={`Text similarity ${comparison.summary.similarityPercent}%`}
                >
                  <div
                    className="comparison-score-fill"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          Number(comparison.summary.similarityPercent) || 0,
                        ),
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="comparison-metrics">
                <div className="comparison-metric added">
                  <span>Added words</span>
                  <strong>{comparison.summary.addedLines}</strong>
                </div>

                <div className="comparison-metric removed">
                  <span>Removed words</span>
                  <strong>{comparison.summary.removedLines}</strong>
                </div>

                <div className="comparison-metric changed">
                  <span>Changed blocks</span>
                  <strong>{comparison.summary.changedBlocks}</strong>
                </div>
              </div>

              <div className="comparison-metadata">
                <span>
                  Raw line similarity:{" "}
                  {comparison.summary.rawLineSimilarityPercent}%
                </span>
                <span>
                  Comparison unit:{" "}
                  {comparison.summary.comparisonUnit?.replace("_", " ")}
                </span>
                <span>
                  Compared:{" "}
                  {comparison.comparedAt
                    ? new Date(comparison.comparedAt).toLocaleString()
                    : "Unavailable"}
                </span>
              </div>
            </div>

            <p className="muted-copy">
              Similarity is based on normalized extracted text. A low similarity
              indicates textual differences, not proof of document tampering.
            </p>

            <div className="comparison-difference-grid">
              <details className="comparison-difference removed">
                <summary className="comparison-difference-heading">
                  <h3>Removed from first document</h3>
                  <span>{comparisonChanges.removed.length}</span>
                </summary>

                {comparisonChanges.removed.length > 0 ? (
                  comparisonChanges.removed.map((line, index) => (
                    <p key={`removed-${index}`}>{line}</p>
                  ))
                ) : (
                  <p>No removed text detected.</p>
                )}
              </details>

              <details className="comparison-difference added">
                <summary className="comparison-difference-heading">
                  <h3>Added in second document</h3>
                  <span>{comparisonChanges.added.length}</span>
                </summary>

                {comparisonChanges.added.length > 0 ? (
                  comparisonChanges.added.map((line, index) => (
                    <p key={`added-${index}`}>{line}</p>
                  ))
                ) : (
                  <p>No added text detected.</p>
                )}
              </details>
            </div>

            <details className="comparison-details">
              <summary>View technical differences</summary>
              <pre className="diff-output">
                {comparison.diff?.join("\n") ||
                  "No textual differences detected."}
              </pre>
            </details>

            <section className="formatting-comparison">
              <h3>Formatting Differences</h3>

              {comparison.formattingComparison?.supported ? (
                <>
                  <p>
                    Formatting changes detected:{" "}
                    <strong>
                      {comparison.formattingComparison.changeCount}
                    </strong>
                  </p>

                  {comparison.formattingComparison.changes.length > 0 ? (
                    comparison.formattingComparison.changes.map(
                      (change, index) => (
                        <div
                          className="formatting-change"
                          key={`${change.paragraph}-${change.property}-${index}`}
                        >
                          <strong>Paragraph {change.paragraph}</strong>
                          <p>Text: {change.text}</p>
                          <p>Property: {change.property}</p>
                          <p>Before: {String(change.before ?? "Default")}</p>
                          <p>After: {String(change.after ?? "Default")}</p>
                        </div>
                      ),
                    )
                  ) : (
                    <p>No formatting differences detected.</p>
                  )}
                </>
              ) : (
                <p>
                  {comparison.formattingComparison?.message ||
                    "Formatting comparison is unavailable."}
                </p>
              )}
            </section>

            <h3>Comparison limitations</h3>
            <ul>
              {comparison.limitations?.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {analysis && (
          <section ref={reportRef} className="details-panel intelligence-panel">
            <p className="tag">DOCUMENT INTELLIGENCE REPORT</p>
            <h2>{analysis.filename}</h2>

            {analysis.riskAssessment && (
              <section className="risk-dashboard">
                <p className="tag">ADVANCED RISK ASSESSMENT</p>

                <div className="risk-dashboard-overview">
                  <div>
                    <span className="risk-score-label">Risk indicator</span>
                    <strong className="risk-score">
                      {analysis.riskAssessment.score}/100
                    </strong>
                    <span
                      className={`risk-level risk-level-${analysis.riskAssessment.level?.toLowerCase()}`}
                    >
                      {analysis.riskAssessment.level}
                    </span>
                  </div>

                  <div className="risk-summary">
                    <strong>{analysis.riskAssessment.summary}</strong>
                    <p>Confidence: {analysis.riskAssessment.confidence}</p>
                    <p>
                      Integrity verification:{" "}
                      {analysis.integrityVerification || "NOT_CHECKED"}
                    </p>
                  </div>
                </div>

                <h3>Evidence contributing to risk</h3>

                {analysis.riskAssessment.evidence?.length > 0 ? (
                  <div className="risk-evidence-list">
                    {analysis.riskAssessment.evidence.map((item) => (
                      <article className="risk-evidence-item" key={item.code}>
                        <div>
                          <strong>{item.label}</strong>
                          <span>
                            {item.points} points · {item.confidence} confidence
                          </span>
                        </div>
                        <p>{item.explanation}</p>
                        {item.sourceMessage && (
                          <small>{item.sourceMessage}</small>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="muted-copy">
                    No recognized risk indicators contributed to this score.
                    This does not prove that the document is authentic.
                  </p>
                )}

                <h3>Recommended action</h3>
                <p>{analysis.riskAssessment.recommendation}</p>

                <details className="risk-limitations">
                  <summary>Scoring method and limitations</summary>
                  <p>{analysis.riskAssessment.scoringMethod}</p>
                  <ul>
                    {analysis.riskAssessment.limitations?.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </details>
              </section>
            )}

            {analysis.evidenceCorrelation && (
              <section className="evidence-intelligence-panel">
                <p className="tag">EVIDENCE INTELLIGENCE</p>
                <h3>Correlated investigation findings</h3>

                <div className="evidence-intelligence-overview">
                  <div>
                    <span>Total findings</span>
                    <strong>{analysis.evidenceCorrelation.findingCount}</strong>
                  </div>
                  <div>
                    <span>Evidence groups</span>
                    <strong>{analysis.evidenceCorrelation.groupCount}</strong>
                  </div>
                  <div>
                    <span>Independent evidence</span>
                    <strong>
                      {analysis.evidenceCorrelation.independentEvidenceCount}
                    </strong>
                  </div>
                </div>

                <h3>Evidence groups</h3>
                {analysis.evidenceCorrelation.groups?.length > 0 ? (
                  analysis.evidenceCorrelation.groups.map((group) => (
                    <article className="evidence-group" key={group.group}>
                      <h4>{group.group}</h4>
                      {group.findings.map((finding) => (
                        <div className="evidence-group-item" key={finding.code}>
                          <strong>{finding.code}</strong>
                          <span>
                            Priority {finding.priority} · {finding.severity}
                          </span>
                          <p>{finding.message}</p>
                        </div>
                      ))}
                    </article>
                  ))
                ) : (
                  <p className="muted-copy">
                    No evidence groups were identified.
                  </p>
                )}

                <h3>Prioritized findings</h3>
                <div className="prioritized-findings">
                  {analysis.evidenceCorrelation.prioritizedFindings?.map(
                    (finding) => (
                      <article key={finding.code}>
                        <strong>{finding.code}</strong>
                        <span>
                          Priority {finding.priority} · {finding.group}
                        </span>
                        <p>{finding.message}</p>
                      </article>
                    ),
                  )}
                </div>

                <h3>Evidence correlations</h3>
                {analysis.evidenceCorrelation.correlations?.length > 0 ? (
                  analysis.evidenceCorrelation.correlations.map(
                    (correlation, index) => (
                      <article
                        className="evidence-correlation"
                        key={`${correlation.type}-${index}`}
                      >
                        <strong>{correlation.type}</strong>
                        <p>{correlation.explanation}</p>
                        <span>
                          Related findings:{" "}
                          {correlation.findingCodes.join(", ")}
                        </span>
                      </article>
                    ),
                  )
                ) : (
                  <p className="muted-copy">
                    No overlapping evidence relationships were identified.
                  </p>
                )}

                <details className="evidence-limitations">
                  <summary>Evidence interpretation limitations</summary>
                  <ul>
                    {analysis.evidenceCorrelation.limitations?.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </details>
              </section>
            )}

            <div className="detail-grid">
              <div>
                <span>Extraction method</span>
                <strong>{analysis.extraction?.method}</strong>
              </div>

              <div>
                <span>Characters extracted</span>
                <strong>{analysis.extraction?.characterCount}</strong>
              </div>

              <div>
                <span>File size</span>
                <strong>{formatSize(analysis.metadata?.sizeBytes)}</strong>
              </div>
            </div>

            <h3>Metadata</h3>
            <pre className="diff-output">
              {JSON.stringify(analysis.metadata, null, 2)}
            </pre>

            {analysis.visualForensics && (
              <div className="forensics-section">
                <p className="tag">IMAGE FORENSICS</p>
                <h3>Visual Forensics Analysis</h3>

                <p>
                  Analysis status:{" "}
                  <strong>{analysis.visualForensics.status}</strong>
                </p>

                <h3>Image Properties</h3>
                <div className="detail-grid">
                  <div>
                    <span>Format</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.format ||
                        "N/A"}
                    </strong>
                  </div>
                  <div>
                    <span>Dimensions</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.width} ×{" "}
                      {analysis.visualForensics.imageProperties?.height}
                    </strong>
                  </div>
                  <div>
                    <span>Color mode</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.colorMode ||
                        "N/A"}
                    </strong>
                  </div>
                  <div>
                    <span>Brightness</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.brightness ??
                        "N/A"}
                    </strong>
                  </div>
                  <div>
                    <span>Contrast</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.contrast ??
                        "N/A"}
                    </strong>
                  </div>
                  <div>
                    <span>Edge intensity</span>
                    <strong>
                      {analysis.visualForensics.imageProperties
                        ?.edgeIntensity ?? "N/A"}
                    </strong>
                  </div>
                </div>

                <h3>Color Channel Analysis</h3>
                <div className="detail-grid">
                  {Object.entries(
                    analysis.visualForensics.imageProperties?.channelMeans ||
                      {},
                  ).map(([channel, value]) => (
                    <div key={channel}>
                      <span>{channel.toUpperCase()} channel average</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>

                <h3>Compression Analysis</h3>
                <div className="detail-grid">
                  <div>
                    <span>Encoding format</span>
                    <strong>
                      {analysis.visualForensics.compressionAnalysis
                        ?.encodingFormat || "N/A"}
                    </strong>
                  </div>
                  <div>
                    <span>JPEG quantization data</span>
                    <strong>
                      {analysis.visualForensics.compressionAnalysis
                        ?.jpegQuantizationTablesAvailable
                        ? "Available"
                        : "Unavailable"}
                    </strong>
                  </div>
                  <div>
                    <span>Quantization tables</span>
                    <strong>
                      {analysis.visualForensics.compressionAnalysis
                        ?.jpegQuantizationTableCount ?? 0}
                    </strong>
                  </div>
                </div>

                <h3>Regional Analysis</h3>
                <p>
                  The image is divided into{" "}
                  {analysis.visualForensics.regionalAnalysis?.gridRows} rows and{" "}
                  {analysis.visualForensics.regionalAnalysis?.gridColumns}{" "}
                  columns for regional contrast analysis.
                </p>

                <div className="detail-grid">
                  {analysis.visualForensics.regionalAnalysis?.regions?.map(
                    (region) => (
                      <div key={`${region.row}-${region.column}`}>
                        <span>
                          Region {region.row}, {region.column}
                        </span>
                        <strong>Brightness: {region.brightness}</strong>
                        <strong>Contrast: {region.contrast}</strong>
                      </div>
                    ),
                  )}
                </div>

                <p>
                  Regional contrast variation:{" "}
                  <strong>
                    {analysis.visualForensics.regionalAnalysis
                      ?.contrastVariation ?? "N/A"}
                  </strong>
                </p>

                <h3>Error Level Analysis (ELA)</h3>

                {analysis.visualForensics.errorLevelAnalysis?.status ===
                "ANALYZED" ? (
                  <>
                    <p>
                      JPEG recompression comparison at quality{" "}
                      <strong>
                        {
                          analysis.visualForensics.errorLevelAnalysis
                            .recompressionQuality
                        }
                      </strong>
                      .
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Mean pixel difference</span>
                        <strong>
                          {
                            analysis.visualForensics.errorLevelAnalysis
                              .meanDifference
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Maximum pixel difference</span>
                        <strong>
                          {
                            analysis.visualForensics.errorLevelAnalysis
                              .maximumDifference
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Regional variation</span>
                        <strong>
                          {
                            analysis.visualForensics.errorLevelAnalysis
                              .regionalVariation
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Analysis method</span>
                        <strong>
                          {analysis.visualForensics.errorLevelAnalysis.method}
                        </strong>
                      </div>
                    </div>

                    <h4>Original Image vs ELA Heatmap</h4>

                    <div className="ela-comparison-grid">
                      {originalImagePreview && (
                        <div className="ela-heatmap-container">
                          <h4>Original Document</h4>
                          <img
                            src={originalImagePreview}
                            alt="Original uploaded document"
                            className="ela-heatmap-image"
                          />
                        </div>
                      )}

                      {analysis.visualForensics.errorLevelAnalysis
                        .heatmapDataUrl && (
                        <div className="ela-heatmap-container">
                          <h4>ELA Heatmap</h4>
                          <img
                            src={
                              analysis.visualForensics.errorLevelAnalysis
                                .heatmapDataUrl
                            }
                            alt="Error Level Analysis heatmap"
                            className="ela-heatmap-image"
                          />
                        </div>
                      )}
                    </div>

                    <p className="muted-text">
                      Brighter red areas represent stronger amplified JPEG
                      recompression differences. These patterns are exploratory
                      indicators, not proof of image manipulation.
                    </p>

                    <h4>Regional ELA Measurements</h4>
                    <div className="ela-grid-orientation">
                      <span>↑ TOP OF IMAGE</span>
                      <span>↓ BOTTOM OF IMAGE</span>
                    </div>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.errorLevelAnalysis.regions?.map(
                        (region) => {
                          const regions =
                            analysis.visualForensics.errorLevelAnalysis.regions;
                          const maxMean = Math.max(
                            ...regions.map((item) => item.meanDifference),
                            1,
                          );

                          const intensity = Math.max(
                            0.08,
                            (region.meanDifference / maxMean) * 0.55,
                          );

                          return (
                            <div
                              key={`${region.row}-${region.column}`}
                              className="ela-region-cell"
                              style={{
                                backgroundColor: `rgba(255, 59, 48, ${intensity})`,
                              }}
                            >
                              <span>
                                R{region.row} · C{region.column}
                              </span>
                              <strong>{region.meanDifference}</strong>
                              <small>Max: {region.maximumDifference}</small>
                            </div>
                          );
                        },
                      )}
                    </div>
                    <div className="ela-intensity-legend">
                      <span>Lower relative difference</span>
                      <div className="ela-legend-gradient" />
                      <span>Higher relative difference</span>
                    </div>

                    <ul>
                      {analysis.visualForensics.errorLevelAnalysis.limitations?.map(
                        (item) => (
                          <li key={item}>{item}</li>
                        ),
                      )}
                    </ul>
                  </>
                ) : (
                  <p>
                    {analysis.visualForensics.errorLevelAnalysis?.reason ||
                      "Error Level Analysis is unavailable for this image."}
                  </p>
                )}

                <h3>Noise Consistency Analysis</h3>

                {analysis.visualForensics.noiseAnalysis?.status ===
                "ANALYZED" ? (
                  <>
                    <p>
                      High-frequency image residuals are measured across{" "}
                      <strong>
                        {analysis.visualForensics.noiseAnalysis.gridRows} ×{" "}
                        {analysis.visualForensics.noiseAnalysis.gridColumns}
                      </strong>{" "}
                      image regions to examine regional consistency.
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Overall mean residual</span>
                        <strong>
                          {
                            analysis.visualForensics.noiseAnalysis
                              .overallMeanResidual
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Regional variation</span>
                        <strong>
                          {
                            analysis.visualForensics.noiseAnalysis
                              .regionalVariation
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Analysis method</span>
                        <strong>
                          {analysis.visualForensics.noiseAnalysis.method}
                        </strong>
                      </div>
                    </div>

                    {analysis.visualForensics.noiseAnalysis.heatmapDataUrl && (
                      <div className="ela-heatmap-container">
                        <h4>Noise Consistency Heatmap</h4>
                        <img
                          src={
                            analysis.visualForensics.noiseAnalysis
                              .heatmapDataUrl
                          }
                          alt="Noise consistency heatmap"
                          className="ela-heatmap-image"
                        />
                      </div>
                    )}

                    <h4>Regional Noise Measurements</h4>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.noiseAnalysis.regions?.map(
                        (region) => {
                          const regions =
                            analysis.visualForensics.noiseAnalysis.regions;

                          const maxResidual = Math.max(
                            ...regions.map((item) => item.meanResidual),
                            1,
                          );

                          const intensity = Math.max(
                            0.08,
                            (region.meanResidual / maxResidual) * 0.55,
                          );

                          return (
                            <div
                              key={`${region.row}-${region.column}`}
                              className="ela-region-cell"
                              style={{
                                backgroundColor: `rgba(59, 130, 246, ${intensity})`,
                              }}
                            >
                              <span>
                                R{region.row} · C{region.column}
                              </span>

                              <strong>{region.meanResidual}</strong>

                              <small>
                                Variation: {region.residualVariation}
                              </small>
                            </div>
                          );
                        },
                      )}
                    </div>

                    <ul>
                      {analysis.visualForensics.noiseAnalysis.limitations?.map(
                        (item) => (
                          <li key={item}>{item}</li>
                        ),
                      )}
                    </ul>
                  </>
                ) : (
                  <p>
                    Noise consistency analysis is unavailable for this image.
                  </p>
                )}

                <h3>Edge &amp; Texture Consistency Analysis</h3>
                {analysis.visualForensics.edgeTextureAnalysis?.status ===
                "ANALYZED" ? (
                  <>
                    <p>
                      Regional edge intensity and texture variation are measured
                      across{" "}
                      <strong>
                        {analysis.visualForensics.edgeTextureAnalysis.gridRows}{" "}
                        ×{" "}
                        {
                          analysis.visualForensics.edgeTextureAnalysis
                            .gridColumns
                        }
                      </strong>{" "}
                      image regions to examine differences in visual detail.
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Overall edge intensity</span>
                        <strong>
                          {
                            analysis.visualForensics.edgeTextureAnalysis
                              .overallEdgeIntensity
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Overall texture variation</span>
                        <strong>
                          {
                            analysis.visualForensics.edgeTextureAnalysis
                              .overallTextureVariation
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Edge intensity variation</span>
                        <strong>
                          {
                            analysis.visualForensics.edgeTextureAnalysis
                              .edgeIntensityVariation
                          }
                        </strong>
                      </div>

                      <div>
                        <span>Texture variation across regions</span>
                        <strong>
                          {
                            analysis.visualForensics.edgeTextureAnalysis
                              .textureVariationAcrossRegions
                          }
                        </strong>
                      </div>
                    </div>

                    {analysis.visualForensics.edgeTextureAnalysis
                      .heatmapDataUrl && (
                      <div className="ela-heatmap-container">
                        <h4>Edge and Texture Heatmap</h4>
                        <img
                          src={
                            analysis.visualForensics.edgeTextureAnalysis
                              .heatmapDataUrl
                          }
                          alt="Edge and texture heatmap"
                          className="ela-heatmap-image"
                        />
                      </div>
                    )}

                    <h4>Regional Edge &amp; Texture Measurements</h4>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.edgeTextureAnalysis.regions?.map(
                        (region) => {
                          const regions =
                            analysis.visualForensics.edgeTextureAnalysis
                              .regions;

                          const maxEdgeIntensity = Math.max(
                            ...regions.map((item) => item.edgeIntensity),
                            1,
                          );

                          const intensity = Math.max(
                            0.08,
                            (region.edgeIntensity / maxEdgeIntensity) * 0.55,
                          );

                          return (
                            <div
                              key={`${region.row}-${region.column}`}
                              className="ela-region-cell"
                              style={{
                                backgroundColor: `rgba(139, 92, 246, ${intensity})`,
                              }}
                            >
                              <span>
                                R{region.row} · C{region.column}
                              </span>
                              <strong>{region.edgeIntensity}</strong>
                              <small>Texture: {region.textureVariation}</small>
                            </div>
                          );
                        },
                      )}
                    </div>

                    <ul>
                      {analysis.visualForensics.edgeTextureAnalysis.limitations?.map(
                        (item) => (
                          <li key={item}>{item}</li>
                        ),
                      )}
                    </ul>
                  </>
                ) : (
                  <p>
                    Edge and texture consistency analysis is unavailable for
                    this image.
                  </p>
                )}

                <h3>Visual Forensics Findings</h3>
                {analysis.visualForensics.findings?.length ? (
                  <ul>
                    {analysis.visualForensics.findings.map((item, index) => (
                      <li key={`${item.code}-${index}`}>
                        <strong>
                          {item.severity.toUpperCase()} · {item.code}
                        </strong>{" "}
                        — {item.message}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No visual anomalies were flagged by the current checks.</p>
                )}

                <h3>Forensic Limitations</h3>
                <ul>
                  {analysis.visualForensics.limitations?.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            <h3>Findings</h3>
            {analysis.findings?.length ? (
              <ul>
                {analysis.findings.map((item, index) => (
                  <li key={`${item.code}-${index}`}>
                    <strong>
                      {item.severity.toUpperCase()} · {item.code}
                    </strong>{" "}
                    — {item.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No extraction warnings were reported.</p>
            )}

            <h3>Extracted text</h3>
            <pre className="extracted-text">
              {analysis.extraction?.text || "No text extracted."}
            </pre>

            <h3>Interpretation limits</h3>
            <ul>
              {analysis.limitations?.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {selectedDocument && (
          <section ref={integrityRef} className="details-panel" id="integrity">
            <div className="section-header">
              <div>
                <p className="tag">DOCUMENT RECORD</p>
                <h2>Integrity details</h2>
              </div>

              <button
                className="secondary-button"
                onClick={() => setSelectedDocument(null)}
              >
                Close
              </button>
            </div>

            <p className="details-filename">{selectedDocument.filename}</p>
            <div className="details-actions">
              <button
                className="primary-button"
                onClick={() => handleDownloadAuditReport(selectedDocument)}
                disabled={reportDownloading}
              >
                {reportDownloading
                  ? "Generating PDF..."
                  : "Download Audit Report"}
              </button>
            </div>

            {verification && (
              <div
                className={`verification-result ${
                  verification.status === "VERIFIED"
                    ? "verified-result"
                    : "modified-result"
                }`}
              >
                <strong>{verification.status}</strong>
                <p>{verification.explanation}</p>
                <small>
                  Checked: {new Date(verification.checkedAt).toLocaleString()}
                </small>
              </div>
            )}

            <div className="detail-grid">
              <div>
                <span>Original fingerprint</span>
                <code>{selectedDocument.sha256Hash}</code>
              </div>

              <div>
                <span>Current status</span>
                <strong>{selectedDocument.status}</strong>
              </div>

              <div>
                <span>Uploaded</span>
                <strong>
                  {selectedDocument.createdAt
                    ? new Date(selectedDocument.createdAt).toLocaleString()
                    : "Previously uploaded"}
                </strong>
              </div>
            </div>
            <h3>Provenance timeline</h3>

            {provenanceLoading ? (
              <p className="muted-copy">Loading provenance events...</p>
            ) : provenance.length === 0 ? (
              <p className="muted-copy">No provenance events recorded yet.</p>
            ) : (
              <div className="history-list">
                {provenance.map((event, index) => (
                  <div
                    className="history-item"
                    key={`${event.eventType}-${event.eventAt}-${index}`}
                  >
                    <strong>{event.eventType.replaceAll("_", " ")}</strong>

                    <span>
                      {event.eventAt
                        ? new Date(event.eventAt).toLocaleString()
                        : "Time unavailable"}
                    </span>

                    <small>{event.description}</small>

                    {event.actorUserId != null && (
                      <small>Actor ID: {event.actorUserId}</small>
                    )}

                    {event.versionNumber != null && (
                      <small>Version: {event.versionNumber}</small>
                    )}

                    {event.filename && <small>File: {event.filename}</small>}

                    {event.sha256Hash && (
                      <small>SHA-256: {event.sha256Hash}</small>
                    )}

                    {event.result && <small>Result: {event.result}</small>}

                    {event.fileAvailable != null && (
                      <small>
                        Snapshot available: {event.fileAvailable ? "Yes" : "No"}
                      </small>
                    )}
                    {event.eventType === "VERSION_UPLOADED" &&
                      event.fileAvailable &&
                      event.versionNumber != null && (
                        <button
                          type="button"
                          onClick={() =>
                            handleVersionDownload(selectedDocument.id, event)
                          }
                          disabled={
                            downloadingVersionId ===
                            `${selectedDocument.id}-${event.versionNumber}`
                          }
                        >
                          {downloadingVersionId ===
                          `${selectedDocument.id}-${event.versionNumber}`
                            ? "Verifying and downloading…"
                            : `Download Version ${event.versionNumber}`}
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}

            <h3>Verification history</h3>

            {history.length === 0 ? (
              <p className="muted-copy">No verification checks recorded yet.</p>
            ) : (
              <div className="history-list">
                {history.map((item) => (
                  <div className="history-item" key={item.id}>
                    <strong>{item.result}</strong>
                    <span>{new Date(item.checkedAt).toLocaleString()}</span>
                    <small>{item.details}</small>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {docxPreviewOpen && (
          <div className="docx-preview-overlay">
            <section className="docx-preview-modal">
              <div className="docx-preview-header">
                <h2>{docxPreviewFilename}</h2>
                <button
                  type="button"
                  onClick={() => {
                    setDocxPreviewOpen(false);
                    setDocxPreviewBlob(null);
                  }}
                >
                  Close
                </button>
              </div>

              {docxPreviewLoading && <p>Rendering document...</p>}

              <div ref={docxPreviewRef} className="docx-preview-render-area" />
            </section>
          </div>
        )}
        <footer className="footer-note">
          TrustGraph reports byte-level integrity evidence. A matching
          fingerprint does not establish that the original document is
          authentic.
        </footer>
      </main>
    </div>
  );
}

export default App;
