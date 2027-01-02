import Stripe from 'stripe';
import * as dotenv from 'dotenv';
import { OFFERS } from '../backend/lib/offers.js';
import { ensurePrice } from '../backend/lib/stripeInvoice.js';

dotenv.config();

const secretKey = process.env.STRIPE_SECRET_KEY;
if (!secretKey) {
  throw new Error('STRIPE_SECRET_KEY must be set before running stripe_setup.ts');
}

const stripe = new Stripe(secretKey);

async function syncOfferLadderPrices() {
  console.log('Syncing canonical AImHighAI 4-plan Offer Ladder in Stripe...');

  for (const offer of Object.values(OFFERS)) {
    const monthlyCents = Math.round(offer.monthlyPrice * 100);
    const setupCents = Math.round(offer.setupPrice * 100);

    if (monthlyCents > 0) {
      const monthlyPrice = await ensurePrice(stripe, {
        offerId: offer.id,
        name: `AImHighAI: ${offer.name}`,
        amountCents: monthlyCents,
        monthly: true,
      });
      console.log(`  [${offer.id}] monthly $${offer.monthlyPrice}/mo -> ${monthlyPrice.id}`);
    }

    if (setupCents > 0) {
      const setupPrice = await ensurePrice(stripe, {
        offerId: offer.id,
        name: `AImHighAI: ${offer.name}`,
        amountCents: setupCents,
        monthly: false,
      });
      console.log(`  [${offer.id}] setup $${offer.setupPrice} -> ${setupPrice.id}`);
    }
  }

  console.log('Canonical Offer Ladder synced successfully!');
}

syncOfferLadderPrices().catch((err) => {
  console.error(err);
  process.exit(1);
});
