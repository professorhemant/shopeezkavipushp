import React from 'react'
import LegalLayout, { CONTACT_EMAIL } from './LegalLayout'

const h2 = { fontSize: 20, marginTop: 28 }

export default function DataDeletion() {
  return (
    <LegalLayout title="Data Deletion Instructions" updated="10 December 2026">
      <p>
        If you messaged Kavipushp Jewels on Instagram and want us to delete the information we hold
        about you, follow these steps.
      </p>

      <h2 style={h2}>How to request deletion</h2>
      <ol>
        <li>
          Send an email to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with the subject
          "Delete my data".
        </li>
        <li>
          In the email, give your Instagram username and, if you shared one, the mobile number you
          sent us. This lets us find your records.
        </li>
        <li>Alternatively, send the same request as a message to our Instagram account @kavipushp.</li>
      </ol>

      <h2 style={h2}>What we delete</h2>
      <ul>
        <li>Your Instagram messages and our replies stored in our system.</li>
        <li>Your Instagram username and ID.</li>
        <li>Your mobile number and any enquiry notes linked to you.</li>
      </ul>
      <p>
        We will complete the deletion within 30 days and confirm by email or message. Records that we
        are required to keep by law, such as tax invoices for purchases you made, may be kept for the
        period the law requires.
      </p>
    </LegalLayout>
  )
}
