import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { SUBSCRIPTION_PLANS, SubscriptionPlanId } from "@/lib/plans";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      merchantId,
      merchantEmail,
      venueId,
      venueName,
      planId = "monthly",
    } = body as {
      merchantId?: string;
      merchantEmail?: string;
      venueId?: string;
      venueName?: string;
      planId?: SubscriptionPlanId;
    };

    if (!merchantId) {
      return NextResponse.json(
        { error: "Λείπει το αναγνωριστικό συνεργάτη (merchantId)." },
        { status: 400 }
      );
    }

    // Ασφαλής ανάγνωση τιμής από server (ποτέ από τον client)
    const selectedPlan =
      planId === "annual_12m"
        ? SUBSCRIPTION_PLANS.annual_12m
        : SUBSCRIPTION_PLANS.monthly;

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "https://boostout.estelo.eu"
    ).replace(/\/$/, "");

    const meta = {
      type: "merchant_venue",
      merchantId,
      venueId: venueId || "",
      venueName: venueName || "",
      planId: selectedPlan.id,
    };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: merchantEmail || undefined,
      line_items: [
        {
          price_data: {
            currency: "eur",
            product_data: {
              name: `Boost Out Business - ${venueName || "Συνδρομή Καταστήματος"}`,
              description: selectedPlan.description,
            },
            unit_amount: selectedPlan.stripeUnitAmount ?? 999,
            recurring: {
              interval: selectedPlan.stripeInterval ?? "month",
            },
          },
          quantity: 1,
        },
      ],
      metadata: meta,
      subscription_data: {
        metadata: meta,
      },
      success_url: `${appUrl}/merchant?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/merchant?subscription=cancelled`,
    });

    return NextResponse.json({ url: session.url });
  } catch (error: unknown) {
    console.error("Stripe Checkout Error:", error);
    const msg =
      error instanceof Error ? error.message : "Σφάλμα δημιουργίας πληρωμής.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}