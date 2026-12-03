# syntax=docker/dockerfile:1
# smetka-web: apps/web as a Next.js standalone server. NEXT_PUBLIC_* values
# are baked in at build (build args from .github/workflows/deploy.yml); the
# browser calls the API under the site's own /api, which Next rewrites to the
# api container (API_INTERNAL_URL, also fixed at build).

FROM node:22.17.1-bookworm-slim AS build
ENV CI=true
RUN npm install -g pnpm@11.21.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter web...
ARG NEXT_PUBLIC_API_URL=https://smetka.mk/api
ARG NEXT_PUBLIC_SITE_URL=https://smetka.mk
ARG NEXT_PUBLIC_IMAGES_URL=https://img.smetka.mk
ARG NEXT_PUBLIC_UMAMI_URL=
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID=
ARG NEXT_PUBLIC_UMAMI_DOMAINS=smetka.mk,www.smetka.mk
ARG NEXT_PUBLIC_ACCOUNTS_ENABLED=
ARG NEXT_PUBLIC_SIGNUP_ENABLED=
ARG NEXT_PUBLIC_RECEIPTS_ENABLED=
ARG NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED=
ARG API_INTERNAL_URL=http://api:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_IMAGES_URL=$NEXT_PUBLIC_IMAGES_URL NEXT_PUBLIC_UMAMI_URL=$NEXT_PUBLIC_UMAMI_URL \
    NEXT_PUBLIC_UMAMI_WEBSITE_ID=$NEXT_PUBLIC_UMAMI_WEBSITE_ID NEXT_PUBLIC_UMAMI_DOMAINS=$NEXT_PUBLIC_UMAMI_DOMAINS \
    NEXT_PUBLIC_ACCOUNTS_ENABLED=$NEXT_PUBLIC_ACCOUNTS_ENABLED NEXT_PUBLIC_SIGNUP_ENABLED=$NEXT_PUBLIC_SIGNUP_ENABLED \
    NEXT_PUBLIC_RECEIPTS_ENABLED=$NEXT_PUBLIC_RECEIPTS_ENABLED \
    NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED=$NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED \
    API_INTERNAL_URL=$API_INTERNAL_URL NEXT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @smetka/shared-types --filter @smetka/validation --filter @smetka/api-client build \
 && pnpm --filter web build \
 && mkdir -p apps/web/public  # empty, so not in git; the copy below needs it

FROM node:22.17.1-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 TZ=Europe/Skopje
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
