import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { stripe } from "@/lib/stripe";
import Stripe from "stripe";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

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