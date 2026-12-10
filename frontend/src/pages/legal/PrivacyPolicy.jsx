import React from 'react'
import LegalLayout, { CONTACT_EMAIL } from './LegalLayout'

const h2 = { fontSize: 20, marginTop: 28 }

export default function PrivacyPolicy() {
  return (
    <LegalLayout title="Privacy Policy" updated="10 December 2026">
      <p>
        Kavipushp Jewels ("we", "us") sells and rents bridal and fashion jewellery and clothing. This
        policy explains what information we collect when you contact us, including through Instagram
        messages, how we use it, and the choices you have.
      </p>

      <h2 style={h2}>What we collect</h2>
      <ul>
        <li>The messages you send to our Instagram account (@kavipushp) and our replies.</li>
        <li>Your Instagram username and the numeric ID Instagram gives us for your account.</li>
        <li>Your mobile number, only if you choose to send it to us in a message.</li>
        <li>Details you volunteer about your order or booking, such as the function date or the pieces you like.</li>
      </ul>
      <p>We do not collect your Instagram password, and we do not receive your payment card details through Instagram.</p>

      <h2 style={h2}>How we use it</h2>
      <ul>
        <li>To answer your questions about prices, rentals, customisation and availability.</li>
        <li>To contact you by phone or WhatsApp about the enquiry you made.</li>
        <li>To keep a record of your enquiry and purchases so we can serve you better.</li>
      </ul>
      <p>Some replies on Instagram are sent automatically by our system. A member of our team follows up on enquiries.</p>

      <h2 style={h2}>Who we share it with</h2>
      <p>
        We do not sell your information. It is stored in our own business system. Messages travel
        through Instagram and Meta, which have their own privacy policies. We share information with
        a service provider only where needed to run our business, such as hosting, and we do not
        allow them to use it for their own purposes.
      </p>

      <h2 style={h2}>How long we keep it</h2>
      <p>
        We keep enquiry and customer records for as long as they are useful for serving you and for
        our accounting needs. You can ask us to delete your data at any time, as described below.
      </p>

      <h2 style={h2}>Your choices</h2>
      <ul>
        <li>Ask what information we hold about you.</li>
        <li>Ask us to correct or delete it. See our <a href="/data-deletion">Data Deletion</a> page.</li>
        <li>Tell us to stop contacting you by phone or WhatsApp.</li>
      </ul>

      <h2 style={h2}>Contact</h2>
      <p>
        For anything about this policy, write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        We may update this policy, and the date at the top shows when it last changed.
      </p>
    </LegalLayout>
  )
}
