import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { CONSUMER_QUOTA } from "@/lib/plans";

export async function POST(req: Request) {
  try {
    const { userId, userEmail } = await req.json();
    if (!userId || !userEmail) {
      return NextResponse.json(
        { error: "Missing userId or userEmail." },
        { status: 400 }
      );
    }

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "https://boostout.estelo.eu"
    ).replace(/\/$/, "");

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: userEmail,
      subscription_data: {
        metadata: {
          userId,
          type: "consumer_unlimited",
        },
      },
      line_items: [
        {
          price_data: {
            currency: "eur",
            product_data: {
              name: "Boost Out Unlimited (Καταναλωτής)",
              description:
                "Απεριόριστες κρατήσεις & QR codes κάθε μήνα χωρίς όριο.",
            },
            unit_amount: CONSUMER_QUOTA.UNLIMITED_STRIPE_CENTS, // €2,99 (299 cents)
            recurring: {
              interval: "month",
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        type: "consumer_unlimited",
        userId,
      },
      success_url: `${appUrl}/account?upgraded=true`,
      cancel_url: `${appUrl}/account?canceled=true`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Consumer Stripe Checkout error:", err);
    return NextResponse.json(
      { error: "Αποτυχία εκκίνησης πληρωμής Stripe." },
      { status: 500 }
    );
  }
}