import { NextResponse } from "next/server";
import Stripe from "stripe";

export async function POST(req: Request) {
  try {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        { error: "Stripe secret key is not configured." },
        { status: 500 }
      );
    }

    const { userId, userEmail } = await req.json();
    if (!userId || !userEmail) {
      return NextResponse.json(
        { error: "Missing userId or userEmail." },
        { status: 400 }
      );
    }

    const stripe = new Stripe(secretKey);
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
      /\/$/,
      ""
    );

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
              description: "Απεριόριστα εισιτήρια & QR codes κάθε μήνα χωρίς όριο.",
            },
            unit_amount: 300, // €3,00 σε cents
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