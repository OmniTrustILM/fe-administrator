# build environment
FROM node:24-alpine AS build

WORKDIR /app

ENV PATH=/app/node_modules/.bin:$PATH

COPY package.json ./
COPY package-lock.json ./

RUN npm ci --silent --ignore-scripts
COPY src ./src
COPY public ./public
COPY index.html vite.config.js tsconfig.json ./
RUN npm run build

# production environment
FROM nginx/nginx-unprivileged:1.31.11-alpine

# Patch base-image OS packages for known CVEs (busybox CVE-2026-38754,
# CVE-2026-124747, CVE-2026-140044; c-ares CVE-2026-33630;
# curl/libcurl CVE-2026-5773, CVE-2026-6276; openssl CVE-2026-14456;
# expat CVE-2026-66046, CVE-2026-76641, CVE-2026-93990; util-linux CVE-2026-53612,
# CVE-2026-53613, CVE-2026-53614, CVE-2026-76642, CVE-2026-78408,
# CVE-2026-78409, CVE-2026-78410; pcre2 CVE-2026-103111).
# Pin the minimum fixed version so the build fails fast if the patched package
# is ever unavailable, keeping the Trivy scan gate reliably green.
USER root
RUN apk add --no-cache --upgrade "busybox>=1.37.0-r35" "busybox-binsh>=1.37.0-r35" "ssl_client>=1.37.0-r35" \
    "c-ares>=1.34.8-r0" "curl>=8.20.0-r0" "libcrypto3>=3.5.8-r0" \
    "libcurl>=8.20.0-r0" "libexpat>=2.8.5-r0" "libssl3>=3.5.8-r0" "libuuid>=2.42.3-r1" "pcre2>=10.49-r0"
USER 101

WORKDIR /usr/share/nginx/html

ENV API_URL=/api
ENV LOGIN_URL=/login
ENV LOGOUT_URL=/logout
ENV ENABLE_PROXIES=true

COPY --from=build /app/build .