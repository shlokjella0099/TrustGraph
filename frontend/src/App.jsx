import './App.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8080'
const api = axios.create({ baseURL: API, timeout: 30000 })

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
  const fileInput = useRef(null)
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

  useEffect(() => { loadDocuments() }, [loadDocuments])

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
      setDocuments((current) => current.map((item) => item.id === doc.id ? documentResponse.data : item))
      setSelectedDocument(documentResponse.data)
      setHistory(historyResponse.data)
      setNotice(`Verification completed: ${response.data.status}.`)
    } catch (error) {
      setPageError(errorMessage(error, 'Verification could not be completed.'))
    } finally {
      setVerifyingId(null)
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
    if (!window.confirm(`Delete "${doc.filename}" and its verification history?`)) return
    setDeletingId(doc.id)
    setPageError('')
    try {
      await api.delete(`/api/documents/${doc.id}`)
      setDocuments((current) => current.filter((item) => item.id !== doc.id))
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

  const openFile = (doc, download = false) => {
    const path = download ? doc.downloadUrl : doc.previewUrl
    window.open(`${API}${path}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">TrustGraph<span className="logo-dot">.</span></div>
        <nav aria-label="Main navigation">
          <a href="#dashboard">Dashboard</a>
          <a href="#documents">Documents</a>
          <a href="#integrity">Integrity</a>
        </nav>
        <span className="connection-pill"><i /> Local workspace</span>
      </header>

      <main className="dashboard" id="dashboard">
        <section className="hero">
          <div>
            <p className="tag">DOCUMENT INTEGRITY PLATFORM</p>
            <h1>Know what<br />you can trust.</h1>
            <p className="description">Preserve document fingerprints, verify file integrity, and keep a traceable history of every check.</p>
            <input ref={fileInput} type="file" onChange={handleUpload} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt" hidden />
            <button className="upload-button" onClick={() => fileInput.current?.click()} disabled={uploading}>
              {uploading ? 'Uploading document…' : '＋ Upload Document'}
            </button>
            <p className="upload-hint">PDF, PNG, JPG, DOC, DOCX or TXT · Maximum 25 MB</p>
            {uploadError && <div className="upload-error">{uploadError}</div>}
          </div>
          <div className="trust-card">
            <p>INTEGRITY OVERVIEW</p>
            <div className="score">{stats.total}</div>
            <span>Documents tracked in this workspace</span>
            <div className="trust-card-foot"><span>SHA-256 fingerprinting</span><span className="live-dot" /></div>
          </div>
        </section>

        {notice && <div className="notice-banner">{notice}</div>}
        {pageError && <div className="upload-error page-error">{pageError}</div>}

        <section className="stats">
          <div className="stat-card"><span>Documents Uploaded</span><strong>{stats.total}</strong><small>Total records stored</small></div>
          <div className="stat-card"><span>Integrity Verified</span><strong>{stats.verified}</strong><small>Current bytes match upload fingerprint</small></div>
          <div className="stat-card"><span>Potentially Modified</span><strong>{stats.modified + stats.missing}</strong><small>{stats.modified} changed · {stats.missing} missing</small></div>
        </section>

        <section className="recent" id="documents">
          <div className="section-header"><div><p className="tag">YOUR WORKSPACE</p><h2>Document library</h2></div><span>{documents.length} records</span></div>
          {loading ? <div className="empty-state"><p>Loading document library…</p></div> : documents.length === 0 ? (
            <div className="empty-state"><h3>No documents uploaded yet</h3><p>Upload a document to create its first integrity fingerprint.</p></div>
          ) : (
            <div className="document-list">
              {documents.map((doc) => (
                <article className={`document-item ${selectedDocument?.id === doc.id ? 'document-selected' : ''}`} key={doc.id}>
                  <div className="document-main">
                    <div className="file-icon">{doc.filename?.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'}</div>
                    <div className="document-title"><strong>{doc.filename}</strong><span>{doc.fileType || 'Unknown type'} · {formatSize(doc.fileSize)}</span></div>
                    <span className={`status-chip status-${(doc.status || 'uploaded').toLowerCase()}`}>{doc.status || 'UPLOADED'}</span>
                  </div>
                  <div className="hash-line"><span>SHA-256</span><code>{doc.sha256Hash}</code></div>
                  <div className="document-actions">
                    <button onClick={() => handleVerify(doc)} disabled={verifyingId === doc.id}>{verifyingId === doc.id ? 'Verifying…' : 'Verify integrity'}</button>
                    <button className="secondary-button" onClick={() => handleSelect(doc)}>Details / history</button>
                    <button className="secondary-button" onClick={() => openFile(doc)}>Preview</button>
                    <button className="secondary-button" onClick={() => openFile(doc, true)}>Download</button>
                    <button className="danger-button" onClick={() => handleDelete(doc)} disabled={deletingId === doc.id}>{deletingId === doc.id ? 'Deleting…' : 'Delete'}</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {selectedDocument && (
          <section className="details-panel" id="integrity">
            <div className="section-header"><div><p className="tag">DOCUMENT RECORD</p><h2>Integrity details</h2></div><button className="secondary-button" onClick={() => setSelectedDocument(null)}>Close</button></div>
            <p className="details-filename">{selectedDocument.filename}</p>
            {verification && <div className={`verification-result ${verification.status === 'VERIFIED' ? 'verified-result' : 'modified-result'}`}><strong>{verification.status}</strong><p>{verification.explanation}</p><small>Checked: {new Date(verification.checkedAt).toLocaleString()}</small></div>}
            <div className="detail-grid"><div><span>Original fingerprint</span><code>{selectedDocument.sha256Hash}</code></div><div><span>Current status</span><strong>{selectedDocument.status}</strong></div><div><span>Uploaded</span><strong>{selectedDocument.createdAt ? new Date(selectedDocument.createdAt).toLocaleString() : 'Previously uploaded'}</strong></div></div>
            <h3>Verification history</h3>
            {history.length === 0 ? <p className="muted-copy">No verification checks recorded yet.</p> : <div className="history-list">{history.map((item) => <div className="history-item" key={item.id}><strong>{item.result}</strong><span>{new Date(item.checkedAt).toLocaleString()}</span><small>{item.details}</small></div>)}</div>}
          </section>
        )}
        <footer className="footer-note">TrustGraph reports byte-level integrity evidence. A matching fingerprint does not establish that the original document is authentic.</footer>
      </main>
    </div>
  )
}

export default App
