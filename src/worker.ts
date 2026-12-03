import app from "@tanstack/react-start/server-entry";
import { withWorkerDatabase } from "../db";
import { receiveAuthEmail } from "./lib/auth-email.server";
import {
  queueAccountEmails,
  withAuthEmailBinding,
  type AuthEmailBinding,
} from "./lib/auth-email-delivery.server";
import {
  withOfferCampaignBinding,
  type OfferCampaignBinding,
} from "./lib/offer-campaign.server";
import { deliverWriterDecisionEmails } from "./lib/writer-decision-email.server";
import { writerSiteRedirect } from "./lib/writer-origin.server";

export { AuthEmailDelivery } from "./lib/auth-email-delivery.server";
export { OfferCampaignDelivery } from "./lib/offer-campaign-delivery.server";

type Environment = {
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  REUSE_DATABASE_CONNECTIONS?: boolean;
  OFFER_CAMPAIGN_DELIVERY?: OfferCampaignBinding;
  AUTH_EMAIL_DELIVERY?: AuthEmailBinding;
  WRITERSWAVE_ORIGIN?: string;
};

export default {
  async scheduled(_event: unknown, env: Environment) {
    await withWorkerDatabase(
      env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL,
      async () => {
        await deliverWriterDecisionEmails();
      },
    );
  },
  fetch(request: Request, env: Environment) {
    const writerRedirect = writerSiteRedirect(request, env.WRITERSWAVE_ORIGIN);
    if (writerRedirect) return writerRedirect;
    if (new URL(request.url).pathname === "/api/auth-email") {
      const delivery = env.AUTH_EMAIL_DELIVERY;
      return receiveAuthEmail(
        request,
        delivery &&
          ((id, messages) => queueAccountEmails(id, messages, delivery)),
      );
    }
    return withWorkerDatabase(
      env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL,
      async () =>
        withOfferCampaignBinding(env.OFFER_CAMPAIGN_DELIVERY, () =>
          withAuthEmailBinding(env.AUTH_EMAIL_DELIVERY, () =>
            app.fetch(request),
          ),
        ),
      env.REUSE_DATABASE_CONNECTIONS === true,
    );
  },
};
