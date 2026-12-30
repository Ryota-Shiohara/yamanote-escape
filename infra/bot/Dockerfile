FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
COPY services/login/package*.json functions/
COPY services/voice/package*.json services/voice/
RUN npm --prefix functions ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm --prefix services/voice ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force
COPY functions/lib/ functions/lib/
COPY functions/scripts/bot-events.mjs functions/scripts/discord-bot.mjs functions/scripts/bot-cache.mjs functions/scripts/
COPY services/owntracks/alerts.mjs services/owntracks/
COPY services/voice/*.mjs services/voice/
USER node
CMD ["node","functions/scripts/discord-bot.mjs"]
