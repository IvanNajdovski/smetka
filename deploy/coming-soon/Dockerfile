# The smetka.mk coming-soon page: static files (page, favicon, the wordmark font) on nginx.
# Built and pushed to ghcr.io by .github/workflows/deploy-coming-soon.yml.
FROM nginx:1.27.5-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html favicon.svg /usr/share/nginx/html/
COPY fonts /usr/share/nginx/html/fonts

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
