import app from "@tanstack/react-start/server-entry";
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
import {
  deliverWriterDecisionEmails,
  withWriterDecisionScheduler,
} from "./lib/writer-decision-email.server";
import {
  withWriterMailRuntime,
  type WriterMailEnvironment,
} from "./lib/writer-gmail.server";
import { writerSiteRedirect } from "./lib/writer-origin.server";

export { AuthEmailDelivery } from "./lib/auth-email-delivery.server";
export { OfferCampaignDelivery } from "./lib/offer-campaign-delivery.server";

type Environment = WriterMailEnvironment & {
  OFFER_CAMPAIGN_DELIVERY?: OfferCampaignBinding;
  AUTH_EMAIL_DELIVERY?: AuthEmailBinding;
};

export default {
  async scheduled(_event: unknown, env: Environment) {
    await withWriterMailRuntime(env, () => deliverWriterDecisionEmails());
  },
  fetch(
    request: Request,
    env: Environment,
    execution?: { waitUntil(promise: Promise<unknown>): void },
  ) {
    const writerRedirect = writerSiteRedirect(request, env.WRITERSWAVE_ORIGIN);
    if (writerRedirect) return writerRedirect;
    return withWriterMailRuntime(env, async () => {
      if (new URL(request.url).pathname === "/api/auth-email") {
        const delivery = env.AUTH_EMAIL_DELIVERY;
        return receiveAuthEmail(
          request,
          delivery &&
            ((id, messages) => queueAccountEmails(id, messages, delivery)),
        );
      }
      return withWriterDecisionScheduler(
        execution
          ? (send) =>
              execution.waitUntil(
                withWriterMailRuntime(env, send).catch(() => undefined),
              )
          : undefined,
        () =>
          withOfferCampaignBinding(env.OFFER_CAMPAIGN_DELIVERY, () =>
            withAuthEmailBinding(env.AUTH_EMAIL_DELIVERY, () =>
              app.fetch(request),
            ),
          ),
      );
    });
  },
};
