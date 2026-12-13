import './App.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import api from './api'
import { useAuth } from './AuthGate'

function formatSize(bytes) {
  if (bytes == null) return 'Unknown size'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function errorMessage(error, fallback) {
  return error?.response?.data?.message || error?.response?.data?.error || fallback
}

function App() {
  const { user, logout } = useAuth()
  const fileInput = useRef(null)
  const reportRef = useRef(null)
  const integrityRef = useRef(null)

  const [documents, setDocuments] = useState([])
  const [uploading, setUploading] = useState(false)
  const [verifyingId, setVerifyingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [uploadError, setUploadError] = useState('')
  const [pageError, setPageError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedDocument, setSelectedDocument] = useState(null)
  const [verification, setVerification] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [analysis, setAnalysis] = useState(null)
  const [originalImagePreview, setOriginalImagePreview] = useState(null)
  const [analyzingId, setAnalyzingId] = useState(null)
  const [compareIds, setCompareIds] = useState([])
  const [comparison, setComparison] = useState(null)
  const [comparing, setComparing] = useState(false)

  useEffect(() => {
    if (analysis) {
      reportRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }
  }, [analysis])

  useEffect(() => {
    if (selectedDocument) {
      integrityRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }
  }, [selectedDocument])

  const loadDocuments = useCallback(async () => {
    setPageError('')
    try {
      const response = await api.get('/api/documents')
      setDocuments(response.data)
    } catch (error) {
      setPageError(errorMessage(error, 'Could not connect to TrustGraph backend.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  const stats = useMemo(() => ({
    total: documents.length,
    verified: documents.filter((item) => item.status === 'VERIFIED').length,
    modified: documents.filter((item) => item.status === 'MODIFIED').length,
    missing: documents.filter((item) => item.status === 'MISSING').length,
  }), [documents])

  const handleUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const formData = new FormData()
    formData.append('file', file)

    setUploading(true)
    setUploadError('')
    setNotice('')

    try {
      const response = await api.post('/api/documents/upload', formData)
      setDocuments((current) => [response.data, ...current])
      setSelectedDocument(response.data)
      setVerification(null)
      setHistory([])
      setNotice('Document uploaded and its SHA-256 fingerprint recorded.')
    } catch (error) {
      setUploadError(errorMessage(error, 'Upload failed. Please try again.'))
    } finally {
      setUploading(false)
    }
  }

  const handleVerify = async (doc) => {
    setVerifyingId(doc.id)
    setPageError('')
    setNotice('')

    try {
      const response = await api.post(`/api/documents/${doc.id}/verify`)
      setVerification(response.data)

      const [documentResponse, historyResponse] = await Promise.all([
        api.get(`/api/documents/${doc.id}`),
        api.get(`/api/documents/${doc.id}/history`),
      ])

      setDocuments((current) =>
        current.map((item) =>
          item.id === doc.id ? documentResponse.data : item
        )
      )
      setSelectedDocument(documentResponse.data)
      setHistory(historyResponse.data)
      setNotice(`Verification completed: ${response.data.status}.`)
    } catch (error) {
      setPageError(errorMessage(error, 'Verification could not be completed.'))
    } finally {
      setVerifyingId(null)
    }
  }


  const handleAnalyze = async (doc) => {
    setAnalyzingId(doc.id)
    setAnalysis(null)
    setOriginalImagePreview(null)
    setPageError('')

    try {
      const response = await api.post(
        `/api/intelligence/documents/${doc.id}/analyze`
      )

      setAnalysis(response.data)

      const isImage = Boolean(response.data.visualForensics)

      if (isImage) {
        const previewResponse = await api.get(doc.previewUrl, {
          responseType: 'blob',
        })

        const previewUrl = URL.createObjectURL(previewResponse.data)
        setOriginalImagePreview(previewUrl)
      }

      setNotice(`Document intelligence completed for ${doc.filename}.`)
    } catch (error) {
      setPageError(
        errorMessage(
          error,
          'Document analysis failed. Ensure the Python intelligence service is running.'
        )
      )
    } finally {
      setAnalyzingId(null)
    }
  }


  const toggleCompare = (id) => {
    setCompareIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : current.length < 2
          ? [...current, id]
          : [current[1], id]
    )
    setComparison(null)
  }

  const handleCompare = async () => {
    if (compareIds.length !== 2) return

    setComparing(true)
    setComparison(null)
    setPageError('')

    try {
      const response = await api.post(
        '/api/intelligence/compare',
        null,
        {
          params: {
            firstDocumentId: compareIds[0],
            secondDocumentId: compareIds[1],
          },
        }
      )
      setComparison(response.data)
    } catch (error) {
      setPageError(errorMessage(error, 'Document comparison failed.'))
    } finally {
      setComparing(false)
    }
  }

  const handleSelect = async (doc) => {
    setSelectedDocument(doc)
    setVerification(null)
    setPageError('')

    try {
      const response = await api.get(`/api/documents/${doc.id}/history`)
      setHistory(response.data)
    } catch {
      setHistory([])
    }
  }

  const handleDelete = async (doc) => {
    if (!window.confirm(`Delete "${doc.filename}" and its verification history?`)) {
      return
    }

    setDeletingId(doc.id)
    setPageError('')

    try {
      await api.delete(`/api/documents/${doc.id}`)
      setDocuments((current) =>
        current.filter((item) => item.id !== doc.id)
      )

      if (selectedDocument?.id === doc.id) {
        setSelectedDocument(null)
        setVerification(null)
        setHistory([])
      }

      setNotice('Document deleted.')
    } catch (error) {
      setPageError(errorMessage(error, 'Delete failed.'))
    } finally {
      setDeletingId(null)
    }
  }


  const openFile = async (doc, download = false) => {
    const path = download ? doc.downloadUrl : doc.previewUrl
    const previewWindow = download
      ? null
      : window.open('about:blank', '_blank')

    try {
      const response = await api.get(path, {
        responseType: 'blob',
      })

      const fileUrl = URL.createObjectURL(response.data)

      if (download) {
        const link = document.createElement('a')
        link.href = fileUrl
        link.download = doc.filename || 'document'
        document.body.appendChild(link)
        link.click()
        link.remove()
      } else if (previewWindow) {
        previewWindow.location.href = fileUrl
      }

      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60000)
    } catch (error) {
      previewWindow?.close()
      setPageError(errorMessage(error, 'Could not open this document.'))
    }
  }


  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">
          TrustGraph<span className="logo-dot">.</span>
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

          <button
            className="logout-button"
            onClick={logout}
            type="button"
          >
            Log out
          </button>
        </div>
      </header >

      <main className="dashboard" id="dashboard">
        <section className="hero">
          <div>
            <p className="tag">DOCUMENT INTEGRITY PLATFORM</p>
            <h1>Know what<br />you can trust.</h1>
            <p className="description">
              Preserve document fingerprints, verify file integrity, and keep a traceable history of every check.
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
              {uploading ? 'Uploading document…' : '＋ Upload Document'}
            </button>

            <p className="upload-hint">
              PDF, PNG, JPG, DOC, DOCX or TXT · Maximum 25 MB
            </p>

            {uploadError && (
              <div className="upload-error">{uploadError}</div>
            )}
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
            <small>{stats.modified} changed · {stats.missing} missing</small>
          </div>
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
              <p>Upload a document to create its first integrity fingerprint.</p>
            </div>
          ) : (
            <div className="document-list">
              {documents.map((doc) => (
                <article
                  className={`document-item ${selectedDocument?.id === doc.id ? 'document-selected' : ''
                    }`}
                  key={doc.id}
                >
                  <div className="document-main">
                    <div className="file-icon">
                      {doc.filename?.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'}
                    </div>

                    <div className="document-title">
                      <strong>{doc.filename}</strong>
                      <span>
                        {doc.fileType || 'Unknown type'} · {formatSize(doc.fileSize)}
                      </span>
                    </div>

                    <span
                      className={`status-chip status-${(doc.status || 'uploaded').toLowerCase()}`}
                    >
                      {doc.status || 'UPLOADED'}
                    </span>
                  </div>

                  <div className="hash-line">
                    <span>SHA-256</span>
                    <code>{doc.sha256Hash}</code>
                  </div>

                  <div className="document-actions">
                    <button
                      onClick={() => handleVerify(doc)}
                      disabled={verifyingId === doc.id}
                    >
                      {verifyingId === doc.id ? 'Verifying…' : 'Verify integrity'}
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
                      {analyzingId === doc.id ? 'Analyzing…' : 'Analyze document'}
                    </button>

                    <label className="compare-choice">
                      <input
                        type="checkbox"
                        checked={compareIds.includes(doc.id)}
                        onChange={() => toggleCompare(doc.id)}
                      />
                      {' '}Compare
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
                      {deletingId === doc.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="compare-toolbar">
            <span>{compareIds.length}/2 documents selected for text comparison</span>
            <button
              className="upload-button"
              onClick={handleCompare}
              disabled={compareIds.length !== 2 || comparing}
            >
              {comparing ? 'Comparing…' : 'Compare selected documents'}
            </button>
          </div>
        </section>

        {comparison && (
          <section className="details-panel intelligence-panel">
            <p className="tag">TEXT COMPARISON REPORT</p>
            <h2>
              {comparison.firstFilename} vs {comparison.secondFilename}
            </h2>

            {comparison.structuredComparison?.documentType === 'travel_document' && (
              <div className="structured-comparison">
                <p className="tag">STRUCTURED FIELD COMPARISON</p>
                <h3>Travel document details</h3>
                <p className="muted-copy">
                  Extracted fields are compared individually to identify matching
                  and differing information.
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
                          <td>{field.firstValue || 'Not found'}</td>
                          <td>{field.secondValue || 'Not found'}</td>
                          <td>
                            <span
                              className={`field-status status-${field.status?.toLowerCase()}`}
                            >
                              {field.status?.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="muted-copy">
                  Different values indicate extracted content differences, not proof
                  of tampering. NOT FOUND means a field could not be reliably extracted.
                </p>
              </div>
            )}

            <div className="detail-grid">
              <div>
                <span>Text similarity</span>
                <strong>{comparison.summary.similarityPercent}%</strong>
              </div>

              <div>
                <span>Added words</span>
                <strong>{comparison.summary.addedLines}</strong>
              </div>

              <div>
                <span>Removed words</span>
                <strong>{comparison.summary.removedLines}</strong>
              </div>
            </div>

            <p className="muted-copy">
              Similarity is based on normalized extracted text. A low similarity
              indicates textual differences, not proof of document tampering.
            </p>

            <details className="comparison-details">
              <summary>View detailed text differences</summary>
              <pre className="diff-output">
                {comparison.diff?.join('\n') || 'No textual differences detected.'}
              </pre>
            </details>

            <h3>Comparison limitations</h3>
            <ul>
              {comparison.limitations?.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {analysis && (
          <section
            ref={reportRef}
            className="details-panel intelligence-panel"
          >
            <p className="tag">DOCUMENT INTELLIGENCE REPORT</p>
            <h2>{analysis.filename}</h2>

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
                  Analysis status:{' '}
                  <strong>
                    {analysis.visualForensics.status}
                  </strong>
                </p>

                <h3>Image Properties</h3>
                <div className="detail-grid">
                  <div>
                    <span>Format</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.format || 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span>Dimensions</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.width} ×{' '}
                      {analysis.visualForensics.imageProperties?.height}
                    </strong>
                  </div>
                  <div>
                    <span>Color mode</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.colorMode || 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span>Brightness</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.brightness ?? 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span>Contrast</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.contrast ?? 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span>Edge intensity</span>
                    <strong>
                      {analysis.visualForensics.imageProperties?.edgeIntensity ?? 'N/A'}
                    </strong>
                  </div>
                </div>

                <h3>Color Channel Analysis</h3>
                <div className="detail-grid">
                  {Object.entries(
                    analysis.visualForensics.imageProperties?.channelMeans || {}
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
                      {analysis.visualForensics.compressionAnalysis?.encodingFormat || 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span>JPEG quantization data</span>
                    <strong>
                      {analysis.visualForensics.compressionAnalysis?.jpegQuantizationTablesAvailable
                        ? 'Available'
                        : 'Unavailable'}
                    </strong>
                  </div>
                  <div>
                    <span>Quantization tables</span>
                    <strong>
                      {analysis.visualForensics.compressionAnalysis?.jpegQuantizationTableCount ?? 0}
                    </strong>
                  </div>
                </div>

                <h3>Regional Analysis</h3>
                <p>
                  The image is divided into{' '}
                  {analysis.visualForensics.regionalAnalysis?.gridRows} rows and{' '}
                  {analysis.visualForensics.regionalAnalysis?.gridColumns} columns
                  for regional contrast analysis.
                </p>

                <div className="detail-grid">
                  {analysis.visualForensics.regionalAnalysis?.regions?.map(
                    (region) => (
                      <div key={`${region.row}-${region.column}`}>
                        <span>
                          Region {region.row}, {region.column}
                        </span>
                        <strong>
                          Brightness: {region.brightness}
                        </strong>
                        <strong>
                          Contrast: {region.contrast}
                        </strong>
                      </div>
                    )
                  )}
                </div>

                <p>
                  Regional contrast variation:{' '}
                  <strong>
                    {analysis.visualForensics.regionalAnalysis?.contrastVariation ?? 'N/A'}
                  </strong>
                </p>


                <h3>Error Level Analysis (ELA)</h3>

                {analysis.visualForensics.errorLevelAnalysis?.status === 'ANALYZED' ? (
                  <>
                    <p>
                      JPEG recompression comparison at quality{' '}
                      <strong>
                        {analysis.visualForensics.errorLevelAnalysis.recompressionQuality}
                      </strong>.
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Mean pixel difference</span>
                        <strong>
                          {analysis.visualForensics.errorLevelAnalysis.meanDifference}
                        </strong>
                      </div>

                      <div>
                        <span>Maximum pixel difference</span>
                        <strong>
                          {analysis.visualForensics.errorLevelAnalysis.maximumDifference}
                        </strong>
                      </div>

                      <div>
                        <span>Regional variation</span>
                        <strong>
                          {analysis.visualForensics.errorLevelAnalysis.regionalVariation}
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

                      {analysis.visualForensics.errorLevelAnalysis.heatmapDataUrl && (
                        <div className="ela-heatmap-container">
                          <h4>ELA Heatmap</h4>
                          <img
                            src={analysis.visualForensics.errorLevelAnalysis.heatmapDataUrl}
                            alt="Error Level Analysis heatmap"
                            className="ela-heatmap-image"
                          />
                        </div>
                      )}
                    </div>

                    <p className="muted-text">
                      Brighter red areas represent stronger amplified JPEG recompression
                      differences. These patterns are exploratory indicators, not
                      proof of image manipulation.
                    </p>

                    <h4>Regional ELA Measurements</h4>
                    <div className="ela-grid-orientation">
                      <span>↑ TOP OF IMAGE</span>
                      <span>↓ BOTTOM OF IMAGE</span>
                    </div>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.errorLevelAnalysis.regions?.map(
                        (region) => {
                          const regions = analysis.visualForensics.errorLevelAnalysis.regions
                          const maxMean = Math.max(
                            ...regions.map((item) => item.meanDifference),
                            1
                          )


                          const intensity = Math.max(
                            0.08,
                            (region.meanDifference / maxMean) * 0.55
                          )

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
                          )
                        }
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
                        )
                      )}
                    </ul>
                  </>
                ) : (
                  <p>
                    {analysis.visualForensics.errorLevelAnalysis?.reason ||
                      'Error Level Analysis is unavailable for this image.'}
                  </p>
                )}

                <h3>Noise Consistency Analysis</h3>

                {analysis.visualForensics.noiseAnalysis?.status === 'ANALYZED' ? (
                  <>
                    <p>
                      High-frequency image residuals are measured across{' '}
                      <strong>
                        {analysis.visualForensics.noiseAnalysis.gridRows} ×{' '}
                        {analysis.visualForensics.noiseAnalysis.gridColumns}
                      </strong>{' '}
                      image regions to examine regional consistency.
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Overall mean residual</span>
                        <strong>
                          {analysis.visualForensics.noiseAnalysis.overallMeanResidual}
                        </strong>
                      </div>

                      <div>
                        <span>Regional variation</span>
                        <strong>
                          {analysis.visualForensics.noiseAnalysis.regionalVariation}
                        </strong>
                      </div>

                      <div>
                        <span>Analysis method</span>
                        <strong>
                          {analysis.visualForensics.noiseAnalysis.method}
                        </strong>
                      </div>
                    </div>

                    <h4>Regional Noise Measurements</h4>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.noiseAnalysis.regions?.map((region) => {
                        const regions = analysis.visualForensics.noiseAnalysis.regions

                        const maxResidual = Math.max(
                          ...regions.map((item) => item.meanResidual),
                          1
                        )

                        const intensity = Math.max(
                          0.08,
                          (region.meanResidual / maxResidual) * 0.55
                        )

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

                            <small>Variation: {region.residualVariation}</small>
                          </div>
                        )
                      })}
                    </div>

                    <ul>
                      {analysis.visualForensics.noiseAnalysis.limitations?.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>Noise consistency analysis is unavailable for this image.</p>
                )}

                <h3>Edge &amp; Texture Consistency Analysis</h3>
                {analysis.visualForensics.edgeTextureAnalysis?.status === 'ANALYZED' ? (
                  <>
                    <p>
                      Regional edge intensity and texture variation are
                      measured across{' '}
                      <strong>
                        {analysis.visualForensics.edgeTextureAnalysis.gridRows} ×{' '}
                        {analysis.visualForensics.edgeTextureAnalysis.gridColumns}
                      </strong>{' '}
                      image regions to examine differences in visual detail.
                    </p>

                    <div className="detail-grid">
                      <div>
                        <span>Overall edge intensity</span>
                        <strong>
                          {analysis.visualForensics.edgeTextureAnalysis.overallEdgeIntensity}
                        </strong>
                      </div>

                      <div>
                        <span>Overall texture variation</span>
                        <strong>
                          {analysis.visualForensics.edgeTextureAnalysis.overallTextureVariation}
                        </strong>
                      </div>

                      <div>
                        <span>Edge intensity variation</span>
                        <strong>
                          {analysis.visualForensics.edgeTextureAnalysis.edgeIntensityVariation}
                        </strong>
                      </div>

                      <div>
                        <span>Texture variation across regions</span>
                        <strong>
                          {analysis.visualForensics.edgeTextureAnalysis.textureVariationAcrossRegions}
                        </strong>
                      </div>
                    </div>

                    <h4>Regional Edge &amp; Texture Measurements</h4>

                    <div className="ela-region-grid">
                      {analysis.visualForensics.edgeTextureAnalysis.regions?.map((region) => {
                        const regions = analysis.visualForensics.edgeTextureAnalysis.regions

                        const maxEdgeIntensity = Math.max(
                          ...regions.map((item) => item.edgeIntensity),
                          1
                        )

                        const intensity = Math.max(
                          0.08,
                          (region.edgeIntensity / maxEdgeIntensity) * 0.55
                        )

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
                            <small>
                              Texture: {region.textureVariation}
                            </small>
                          </div>
                        )
                      })}
                    </div>

                    <ul>
                      {analysis.visualForensics.edgeTextureAnalysis.limitations?.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>
                    Edge and texture consistency analysis is unavailable for this image.
                  </p>
                )}


                <h3>Visual Forensics Findings</h3>
                {analysis.visualForensics.findings?.length ? (
                  <ul>
                    {analysis.visualForensics.findings.map((item, index) => (
                      <li key={`${item.code}-${index}`}>
                        <strong>
                          {item.severity.toUpperCase()} · {item.code}
                        </strong>
                        {' '}— {item.message}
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
                    </strong>
                    {' '}— {item.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No extraction warnings were reported.</p>
            )}

            <h3>Extracted text</h3>
            <pre className="extracted-text">
              {analysis.extraction?.text || 'No text extracted.'}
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
          <section
            ref={integrityRef}
            className="details-panel"
            id="integrity"
          >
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

            <p className="details-filename">
              {selectedDocument.filename}
            </p>

            {verification && (
              <div
                className={`verification-result ${verification.status === 'VERIFIED'
                  ? 'verified-result'
                  : 'modified-result'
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
                    : 'Previously uploaded'}
                </strong>
              </div>
            </div>

            <h3>Verification history</h3>

            {history.length === 0 ? (
              <p className="muted-copy">
                No verification checks recorded yet.
              </p>
            ) : (
              <div className="history-list">
                {history.map((item) => (
                  <div className="history-item" key={item.id}>
                    <strong>{item.result}</strong>
                    <span>
                      {new Date(item.checkedAt).toLocaleString()}
                    </span>
                    <small>{item.details}</small>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="footer-note">
          TrustGraph reports byte-level integrity evidence. A matching fingerprint does not establish that the original document is authentic.
        </footer>
      </main>
    </div >
  )
}

export default App
