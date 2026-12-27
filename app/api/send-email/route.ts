import { NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { Resend } from "resend";

type EmailType = "application_received" | "pre_approved" | "account_activated";

// Όλοι οι εξουσιοδοτημένοι διαχειριστές (για έλεγχο ταυτότητας Admin actions)
const AUTHORIZED_ADMIN_EMAILS = [
  "skampanar@gmail.com",
  "olga_dre@yahoo.gr",
  "tommyanastaso@gmail.com",
];

// Ποιοι admins λαμβάνουν email ειδοποίησης για νέες αιτήσεις
// (Ξεσχολίασε τα άλλα 2 μόλις είσαι έτοιμος για το επίσημο launch)
const ADMIN_NOTIFICATION_EMAILS = [
  "skampanar@gmail.com",
  // "olga_dre@yahoo.gr",
  // "tommyanastaso@gmail.com",
];

interface EmailPayload {
  type: EmailType;
  to: string;
  contactName: string;
  companyName: string;
  venueName: string;
  venueArea?: string;
  phone?: string;
  vatNumber?: string;
  planLabel?: string;
  price?: number;
  paymentReference?: string;
  paymentLink?: string;
  isExistingUser?: boolean;
  tempPassword?: string;
}

function escapeHtml(value?: string | number): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

function buildEmailContent(data: EmailPayload): { subject: string; html: string } {
  const iban = process.env.COMPANY_IBAN || "GR00 0000 0000 0000 0000 0000 000";
  const beneficiary = process.env.COMPANY_BENEFICIARY || "BOOST OUT Ι.Κ.Ε.";
  const isFreeTrial = !data.price || data.price === 0;
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://boostout.estelo.eu"
  ).replace(/\/$/, "");

  const contactName = escapeHtml(data.contactName);
  const companyName = escapeHtml(data.companyName);
  const venueName = escapeHtml(data.venueName);
  const planLabel = escapeHtml(data.planLabel || "Πρώτοι 6 Μήνες Δωρεάν");
  const paymentReference = escapeHtml(data.paymentReference);
  const emailTo = escapeHtml(data.to);
  const tempPassword = escapeHtml(data.tempPassword);

  if (data.type === "application_received") {
    return {
      subject: `Λάβαμε την αίτηση συνεργασίας σας — ${data.venueName} | Boost Out`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
          <h2 style="color: #FE6E00;">Boost Out Partners</h2>
          <p>Γεια σας <strong>${contactName}</strong>,</p>
          <p>Επιβεβαιώνουμε ότι λάβαμε επιτυχώς την αίτηση συνεργασίας για το κατάστημα <strong>${venueName}</strong> (${companyName}).</p>
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px; margin: 16px 0;">
            <p style="margin: 0;"><strong>Πακέτο Εκκίνησης:</strong> ${planLabel} (${isFreeTrial ? "ΔΩΡΕΑΝ" : `${data.price}€ + ΦΠΑ`})</p>
            <p style="margin: 6px 0 0;"><strong>Κατάσταση:</strong> Υπό εξέταση από την ομάδα μας</p>
          </div>
          <p>Η ομάδα μας θα εξετάσει τα στοιχεία σας εντός 24 εργάσιμων ωρών και θα σας αποστείλει email με τους όρους συμμετοχής και τις οδηγίες ενεργοποίησης.</p>
          <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">Με εκτίμηση,<br/>Η ομάδα του Boost Out · Eat · Drink · Save</p>
        </div>
      `,
    };
  }

  if (data.type === "pre_approved") {
    return {
      subject: `Προέγκριση Αίτησης & Όροι Συμμετοχής — ${data.venueName} | Boost Out`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
          <h2 style="color: #FE6E00;">Η αίτησή σας προεγκρίθηκε! 🎉</h2>
          <p>Γεια σας <strong>${contactName}</strong>,</p>
          <p>Με χαρά σας ενημερώνουμε ότι η αίτηση για το κατάστημα <strong>${venueName}</strong> προεγκρίθηκε από την ομάδα του Boost Out.</p>

          <h3 style="margin-top: 20px;">1. Όροι Συμμετοχής</h3>
          <ul style="padding-left: 18px; font-size: 14px;">
            <li>Η συνεργασία αφορά αποκλειστικά το κατάστημα <strong>${venueName}</strong>.</li>
            <li>Το κατάστημα δεσμεύεται να τιμά τις εκπτώσεις και τις ώρες που δημοσιεύει στην πλατφόρμα (με επιβεβαίωση QR ή μοναδικού κωδικού).</li>
            <li>Οι πρώτοι <strong>6 μήνες είναι εντελώς δωρεάν</strong>, χωρίς κάρτα και χωρίς δέσμευση. Μετά τους 6 μήνες επιλέγετε ελεύθερα: <strong>Μηνιαίο 9,99 €/μήνα</strong> χωρίς δέσμευση, ή <strong>Ετήσιο 7,99 €/μήνα</strong> (95,88 €/έτος εφάπαξ).</li>
          </ul>

          ${
            isFreeTrial
              ? `<div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 16px; margin: 16px 0;">
                   <p style="margin: 0; color: #166534;"><strong>Δωρεάν Περίοδος Εκκίνησης (6 Μήνες):</strong> Δεν απαιτείται καμία πληρωμή τώρα. Ο λογαριασμός σας θα ενεργοποιηθεί άμεσα από την ομάδα μας.</p>
                 </div>`
              : `<h3 style="margin-top: 20px;">2. Ολοκλήρωση Πληρωμής</h3>
                 <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 12px; padding: 16px; margin: 12px 0;">
                   <p style="margin: 0;"><strong>Πακέτο:</strong> ${planLabel}</p>
                   <p style="margin: 6px 0;"><strong>Ποσό:</strong> ${data.price}€ (+ 24% ΦΠΑ)</p>
                   <p style="margin: 6px 0;"><strong>Δικαιούχος:</strong> ${escapeHtml(beneficiary)}</p>
                   <p style="margin: 6px 0;"><strong>IBAN:</strong> <code>${escapeHtml(iban)}</code></p>
                   <p style="margin: 6px 0 0;"><strong>Υποχρεωτική Αιτιολογία Κατάθεσης:</strong> <strong style="color: #FE6E00;">${paymentReference}</strong></p>
                 </div>`
          }
          ${
            data.paymentLink
              ? `<p style="margin: 16px 0;"><a href="${escapeHtml(data.paymentLink)}" style="display:inline-block;background:#FE6E00;color:#09090B;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold;">Πληρωμή με Κάρτα →</a></p>`
              : ""
          }
          <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">Με εκτίμηση,<br/>Η ομάδα του Boost Out</p>
        </div>
      `,
    };
  }

  return {
    subject: `Ο λογαριασμός σας ενεργοποιήθηκε! — ${data.venueName} | Boost Out`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
        <h2 style="color: #16a34a;">Καλώς ήρθατε στο Boost Out! ✓</h2>
        <p>Γεια σας <strong>${contactName}</strong>,</p>
        <p>Το κατάστημα <strong>${venueName}</strong> είναι πλέον ενεργό στην πλατφόρμα του Boost Out.</p>
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0;"><strong>Email Σύνδεσης:</strong> ${emailTo}</p>
          ${
            data.isExistingUser
              ? `<p style="margin: 6px 0 0;"><strong>Κωδικός:</strong> Χρησιμοποιήστε τον υπάρχοντα κωδικό του λογαριασμού σας.</p>`
              : `<p style="margin: 6px 0 0;"><strong>Προσωρινός Κωδικός:</strong> <code>${tempPassword}</code></p>`
          }
        </div>
        <p>Μπορείτε να συνδεθείτε στον λογαριασμό σας για να διαχειριστείτε τις προσφορές, το ημερολόγιο και τα χαρακτηριστικά του καταστήματός σας:</p>
        <p style="margin: 16px 0;">
          <a href="${appUrl}/login?role=merchant" style="display:inline-block;background:#FE6E00;color:#09090B;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold;">
            Σύνδεση στο Merchant Panel →
          </a>
        </p>
        <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">Καλή αρχή,<br/>Η ομάδα του Boost Out</p>
      </div>
    `,
  };
}

function buildAdminNotification(data: EmailPayload): { subject: string; html: string } {
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://boostout.estelo.eu"
  ).replace(/\/$/, "");

  return {
    subject: `🔔 Νέα Αίτηση Boost Out: ${data.venueName} (${data.planLabel || "Συνδρομή"})`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
        <h2 style="color: #dc2626;">Νέα Αίτηση Συνεργασίας — Boost Out Admin</h2>
        <p>Υποβλήθηκε νέα αίτηση από κατάστημα και αναμένει έλεγχο &amp; προέγκριση:</p>
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px; margin: 16px 0; font-size: 14px;">
          <p style="margin: 0;"><strong>Κατάστημα:</strong> ${escapeHtml(data.venueName)}${data.venueArea ? ` (${escapeHtml(data.venueArea)})` : ""}</p>
          <p style="margin: 6px 0 0;"><strong>Επιχείρηση:</strong> ${escapeHtml(data.companyName)}${data.vatNumber ? ` — ΑΦΜ: ${escapeHtml(data.vatNumber)}` : ""}</p>
          <p style="margin: 6px 0 0;"><strong>Υπεύθυνος:</strong> ${escapeHtml(data.contactName)}${data.phone ? ` • ${escapeHtml(data.phone)}` : ""}</p>
          <p style="margin: 6px 0 0;"><strong>Email:</strong> ${escapeHtml(data.to)}</p>
          <p style="margin: 6px 0 0;"><strong>Πακέτο:</strong> ${escapeHtml(data.planLabel || "Πρώτοι 6 Μήνες Δωρεάν")} (${!data.price ? "ΔΩΡΕΑΝ" : `${data.price}€ + ΦΠΑ`})</p>
          ${data.paymentReference ? `<p style="margin: 6px 0 0;"><strong>Κωδικός Αίτησης:</strong> <code>${escapeHtml(data.paymentReference)}</code></p>` : ""}
        </div>
        <p>
          <a href="${appUrl}/admin" style="display:inline-block;background:#FE6E00;color:#09090B;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold;">
            Άνοιγμα Admin Panel →
          </a>
        </p>
      </div>
    `,
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as EmailPayload;

    if (!body.to || !body.type) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const cleanEmail = body.to.trim().toLowerCase();

    // --- ΕΛΕΓΧΟΣ ΑΣΦΑΛΕΙΑΣ ---
    if (body.type === "pre_approved" || body.type === "account_activated") {
      // Απαιτείται έγκυρο Firebase Admin Token
      const authHeader = req.headers.get("authorization") || "";
      const token = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";

      if (!token) {
        return NextResponse.json(
          { error: "Unauthorized: Missing admin token." },
          { status: 401 }
        );
      }

      try {
        // Βεβαιωνόμαστε ότι έχει αρχικοποιηθεί το admin app μέσω adminDb
        void adminDb;
        const decoded = await getAuth().verifyIdToken(token);
        const callerEmail = (decoded.email || "").toLowerCase().trim();

        if (!AUTHORIZED_ADMIN_EMAILS.includes(callerEmail)) {
          return NextResponse.json(
            { error: "Forbidden: Admin access required." },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: "Unauthorized: Invalid token." },
          { status: 401 }
        );
      }
    } else if (body.type === "application_received") {
      // Επιβεβαίωση ότι υπάρχει πραγματική αίτηση στη βάση (αποτρέπει open-relay spam)
      if (!body.paymentReference) {
        return NextResponse.json(
          { error: "Missing paymentReference." },
          { status: 400 }
        );
      }

      const appSnap = await adminDb
        .collection("partner_applications")
        .where("paymentReference", "==", body.paymentReference)
        .where("email", "==", cleanEmail)
        .limit(1)
        .get();

      if (appSnap.empty) {
        return NextResponse.json(
          { error: "Matching application not found." },
          { status: 403 }
        );
      }

      const appDoc = appSnap.docs[0];
      if (appDoc.data().applicationEmailSent === true) {
        return NextResponse.json({ ok: true, alreadySent: true });
      }

      await appDoc.ref.update({
        applicationEmailSent: true,
        applicationEmailSentAt: FieldValue.serverTimestamp(),
      });
    } else {
      return NextResponse.json(
        { error: "Unsupported email type." },
        { status: 400 }
      );
    }

    const { subject, html } = buildEmailContent({ ...body, to: cleanEmail });
    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      console.log("📧 [DEV EMAIL PREVIEW]", { to: cleanEmail, subject });
      return NextResponse.json({ ok: true, devMode: true });
    }

    const resend = new Resend(apiKey);
    const from =
      process.env.EMAIL_FROM ||
      "Boost Out Partners <noreply@boostout.estelo.eu>";
    const devOverride = process.env.DEV_EMAIL_OVERRIDE;

    const { data, error } = await resend.emails.send({
      from,
      to: devOverride || cleanEmail,
      subject: devOverride ? `[TEST → ${cleanEmail}] ${subject}` : subject,
      html,
    });

    if (error) {
      console.error("Resend error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (body.type === "application_received") {
      const adminMail = buildAdminNotification({ ...body, to: cleanEmail });
      const { error: adminErr } = await resend.emails.send({
        from,
        to: devOverride || ADMIN_NOTIFICATION_EMAILS,
        subject: devOverride
          ? `[ADMIN TEST] ${adminMail.subject}`
          : adminMail.subject,
        html: adminMail.html,
      });

      if (adminErr) {
        console.error("Admin notification error:", adminErr);
      }
    }

    return NextResponse.json({ ok: true, id: data?.id });
  } catch (err) {
    console.error("Email route error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}