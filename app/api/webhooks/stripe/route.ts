import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { stripe } from "@/lib/stripe";
import { SUBSCRIPTION_PLANS, SubscriptionPlanId } from "@/lib/plans";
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
    const errorMsg =
      err instanceof Error ? err.message : "Webhook signature error";
    console.error("⚠️ Webhook signature verification failed:", errorMsg);
    return NextResponse.json({ error: errorMsg }, { status: 400 });
  }

  const activateVenueSubscription = async (
    merchantId: string | undefined,
    venueId: string | undefined,
    planIdRaw: string | undefined,
    stripeCustomerId?: string,
    stripeSubscriptionId?: string
  ) => {
    const planId: SubscriptionPlanId =
      planIdRaw === "annual_12m" ? "annual_12m" : "monthly";
    const plan = SUBSCRIPTION_PLANS[planId];

    const nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + plan.durationMonths);
    const validUntil = nextDate.toLocaleDateString("el-GR");

    const subPayload = {
      plan: plan.id,
      planLabel: plan.label,
      durationMonths: plan.durationMonths,
      status: "active",
      price: plan.price,
      validUntil,
      ...(stripeCustomerId ? { stripeCustomerId } : {}),
      ...(stripeSubscriptionId ? { stripeSubscriptionId } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (venueId) {
      await adminDb
        .collection("venues")
        .doc(venueId)
        .set(
          {
            isPublished: true,
            subscriptionStatus: "active",
            monthlyPrice: plan.monthlyEquivalent,
            validUntil,
            subscription: subPayload,
          },
          { merge: true }
        );
    }

    if (merchantId) {
      await adminDb
        .collection("merchants")
        .doc(merchantId)
        .set({ subscription: subPayload }, { merge: true });
    }
  };

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const merchantId = session.metadata?.merchantId;
        const venueId = session.metadata?.venueId;
        const planId = session.metadata?.planId;

        if (merchantId || venueId) {
          await activateVenueSubscription(
            merchantId,
            venueId,
            planId,
            session.customer as string,
            session.subscription as string
          );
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
                  price: 2.99,
                  stripeCustomerId: session.customer as string,
                  stripeSubscriptionId: session.subscription as string,
                  updatedAt: Date.now(),
                },
              },
              { merge: true }
            );

          const customerEmail =
            session.customer_details?.email || session.customer_email;
          const targetEmail = process.env.DEV_EMAIL_OVERRIDE || customerEmail;

          if (resend && targetEmail) {
            try {
              const { error: emailErr } = await resend.emails.send({
                from:
                  process.env.EMAIL_FROM ||
                  "Boost Out <no-reply@boostout.estelo.eu>",
                to: targetEmail,
                subject: "⭐ Ενεργοποιήθηκε το Boost Out Unlimited (€2,99/μήνα)",
                html: `
                  <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111;">
                    <h2 style="color: #FE6E00; margin-bottom: 8px;">Καλώς ήρθες στο Boost Out Unlimited! 🎉</h2>
                    <p style="font-size: 14px; line-height: 1.6;">
                      Λάβαμε επιτυχώς την πληρωμή σου ύψους <strong>€2,99</strong> για τη μηνιαία συνδρομή <strong>Boost Out Unlimited</strong>.
                    </p>
                    <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 12px; padding: 16px; margin: 16px 0;">
                      <p style="margin: 0; font-size: 13px;"><strong>Πλάνο:</strong> Unlimited (Απεριόριστες κρατήσεις & QR codes)</p>
                      <p style="margin: 6px 0 0; font-size: 13px;"><strong>Ποσό:</strong> €2,99 / μήνα</p>
                      <p style="margin: 6px 0 0; font-size: 13px;"><strong>Ημερομηνία:</strong> ${new Date().toLocaleDateString("el-GR")}</p>
                    </div>
                    <p style="font-size: 13px; color: #555;">
                      Μπορείς να δεις το ενεργό σου πλάνο οποιαδήποτε στιγμή από το <strong>Προφίλ</strong> σου στην εφαρμογή.
                    </p>
                  </div>
                `,
              });
              if (emailErr) console.error("⚠️ Resend email error:", emailErr);
            } catch (emailErr) {
              console.error("⚠️ Resend email error:", emailErr);
            }
          }
        }

        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const subMeta = (invoice as any).subscription_details?.metadata || {};
        if (subMeta.merchantId || subMeta.venueId) {
          await activateVenueSubscription(
            subMeta.merchantId,
            subMeta.venueId,
            subMeta.planId,
            invoice.customer as string
          );
        }
        break;
      }

      case "customer.subscription.deleted":
      case "invoice.payment_failed": {
        const objectData = event.data.object as {
          customer?: string;
          metadata?: { merchantId?: string; venueId?: string; userId?: string };
        };
        const merchantId = objectData.metadata?.merchantId;
        let venueId = objectData.metadata?.venueId;
        let userId = objectData.metadata?.userId;

        if (!venueId && objectData.customer) {
          const venueSnap = await adminDb
            .collection("venues")
            .where("subscription.stripeCustomerId", "==", objectData.customer)
            .limit(1)
            .get();
          if (!venueSnap.empty) venueId = venueSnap.docs[0].id;
        }

        if (venueId) {
          await adminDb
            .collection("venues")
            .doc(venueId)
            .set(
              {
                isPublished: false,
                subscriptionStatus: "past_due",
                subscription: {
                  status: "past_due",
                  updatedAt: FieldValue.serverTimestamp(),
                },
              },
              { merge: true }
            );
        }

        if (merchantId) {
          await adminDb
            .collection("merchants")
            .doc(merchantId)
            .set(
              {
                subscription: {
                  status: "past_due",
                  updatedAt: FieldValue.serverTimestamp(),
                },
              },
              { merge: true }
            );
        }

        if (!userId && objectData.customer) {
          const userSnap = await adminDb
            .collection("users")
            .where(
              "consumerSubscription.stripeCustomerId",
              "==",
              objectData.customer
            )
            .limit(1)
            .get();
          if (!userSnap.empty) userId = userSnap.docs[0].id;
        }

        if (userId) {
          await adminDb
            .collection("users")
            .doc(userId)
            .set(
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