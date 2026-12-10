import React from 'react'

const EMAIL = 'kavipushpdigital@gmail.com'

export const CONTACT_EMAIL = EMAIL

export default function LegalLayout({ title, updated, children }) {
  return (
    <div style={{ minHeight: '100vh', background: '#faf7f2', color: '#2b2118', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
      <header style={{ background: '#1f1a17', color: '#fff', padding: '18px 24px', letterSpacing: 2, fontWeight: 700 }}>
        KAVIPUSHP JEWELS
      </header>
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 20px 64px', lineHeight: 1.7, fontSize: 16 }}>
        <h1 style={{ fontSize: 30, margin: '0 0 6px' }}>{title}</h1>
        <p style={{ color: '#7a6a5a', marginTop: 0 }}>Last updated: {updated}</p>
        {children}
        <hr style={{ margin: '32px 0', border: 0, borderTop: '1px solid #e2d8c8' }} />
        <p>
          Questions? Email us at <a href={`mailto:${EMAIL}`}>{EMAIL}</a>.
        </p>
      </main>
    </div>
  )
}
