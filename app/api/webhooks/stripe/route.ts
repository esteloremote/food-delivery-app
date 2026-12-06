import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";
import { Resend } from "resend";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");
  const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

  if (!signature || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json(
      { error: "Missing stripe signature or secret" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Webhook signature error";
    console.error("⚠️ Webhook signature verification failed:", errorMsg);
    return NextResponse.json({ error: errorMsg }, { status: 400 });
  }

  try {
    switch (event.type) {
      // 1. Επιτυχής αρχική πληρωμή συνδρομής
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const merchantId = session.metadata?.merchantId;

        if (merchantId) {
          const nextDate = new Date();
          nextDate.setMonth(nextDate.getMonth() + 1);

          await adminDb.collection("merchants").doc(merchantId).update({
            "subscription.status": "active",
            "subscription.stripeCustomerId": session.customer as string,
            "subscription.stripeSubscriptionId": session.subscription as string,
            "subscription.validUntil": nextDate.toLocaleDateString("el-GR"),
            "subscription.updatedAt": FieldValue.serverTimestamp(),
          });
        }

        if (
          session.metadata?.type === "consumer_unlimited" &&
          session.metadata?.userId
        ) {
          await adminDb
            .collection("users")
            .doc(session.metadata.userId)
            .set(
              {
                consumerSubscription: {
                  status: "active",
                  plan: "unlimited",
                  price: 3,
                  stripeCustomerId: session.customer as string,
                  stripeSubscriptionId: session.subscription as string,
                  updatedAt: Date.now(),
                },
              },
              { merge: true }
            );

            // Αποστολή email επιβεβαίωσης πληρωμής με Resend
            const customerEmail =
         session.customer_details?.email || session.customer_email;
       const targetEmail = process.env.DEV_EMAIL_OVERRIDE || customerEmail;

          if (resend && targetEmail) {
            try {
              const { error: emailErr } = await resend.emails.send({
                from: process.env.EMAIL_FROM || "Boost Out <onboarding@resend.dev>",
                to: targetEmail,
                subject: "⭐ Ενεργοποιήθηκε το Boost Out Unlimited (€3/μήνα)",
                html: `
                  <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111;">
                    <h2 style="color: #ea580c; margin-bottom: 8px;">Καλώς ήρθες στο Boost Out Unlimited! 🎉</h2>
                    <p style="font-size: 14px; line-height: 1.6;">
                      Λάβαμε επιτυχώς την πληρωμή σου ύψους <strong>€3,00</strong> για τη μηνιαία συνδρομή <strong>Boost Out Unlimited</strong>.
                    </p>
                    <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 12px; padding: 16px; margin: 16px 0;">
                      <p style="margin: 0; font-size: 13px;"><strong>Πλάνο:</strong> Unlimited (Απεριόριστα εισιτήρια & QR codes)</p>
                      <p style="margin: 6px 0 0; font-size: 13px;"><strong>Ποσό:</strong> €3,00 / μήνα</p>
                      <p style="margin: 6px 0 0; font-size: 13px;"><strong>Ημερομηνία:</strong> ${new Date().toLocaleDateString("el-GR")}</p>
                    </div>
                    <p style="font-size: 13px; color: #555;">
                      Μπορείς να δεις το ενεργό σου πλάνο οποιαδήποτε στιγμή από τις <strong>Ρυθμίσεις Λογαριασμού</strong> στην εφαρμογή.
                    </p>
                    <p style="font-size: 12px; color: #888; margin-top: 24px;">
                      Ευχαριστούμε που χρησιμοποιείς το Boost Out!
                    </p>
                  </div>
                `,
              });
              if (emailErr) {
                console.error("⚠️ Resend email error:", emailErr);
              }
            } catch (emailErr) {
              console.error("⚠️ Resend email error:", emailErr);
            }
          }
        }

        break;
      }

      // 2. Επιτυχής μηνιαία ανανέωση
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const subData = (invoice as any).subscription_details?.metadata;
        const merchantId = subData?.merchantId;

        if (merchantId) {
          const nextDate = new Date();
          nextDate.setMonth(nextDate.getMonth() + 1);

          await adminDb.collection("merchants").doc(merchantId).update({
            "subscription.status": "active",
            "subscription.validUntil": nextDate.toLocaleDateString("el-GR"),
            "subscription.updatedAt": FieldValue.serverTimestamp(),
          });
        }
        break;
      }

      // 3. Αποτυχία πληρωμής ή ακύρωση συνδρομής
      case "customer.subscription.deleted":
      case "invoice.payment_failed": {
        const objectData = event.data.object as {
          customer?: string;
          metadata?: { merchantId?: string; userId?: string };
        };
        const merchantId = objectData.metadata?.merchantId;
        let userId = objectData.metadata?.userId;

        if (merchantId) {
          await adminDb.collection("merchants").doc(merchantId).update({
            "subscription.status": "past_due",
            "subscription.updatedAt": FieldValue.serverTimestamp(),
          });
        }

        // Αν λείπει το userId από τα metadata, ψάχνουμε τον χρήστη με το stripeCustomerId
        if (!userId && objectData.customer) {
          const userSnap = await adminDb
            .collection("users")
            .where("consumerSubscription.stripeCustomerId", "==", objectData.customer)
            .limit(1)
            .get();

          if (!userSnap.empty) {
            userId = userSnap.docs[0].id;
          }
        }

        if (userId) {
          await adminDb.collection("users").doc(userId).set(
            {
              consumerSubscription: {
                status: "past_due",
                updatedAt: Date.now(),
              },
            },
            { merge: true }
          );

        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Error updating subscription in Firestore:", err);
    return NextResponse.json(
      { error: "Failed to process webhook event" },
      { status: 500 }
    );
  }
}