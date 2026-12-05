# Sala de Operações: imagem construída a partir do próprio repositório (sem dependências externas).
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORTA=3000 DADOS_DIR=/app/dados TZ=America/Sao_Paulo
COPY servidor.mjs ./
COPY src ./src
COPY site ./site
RUN node --check servidor.mjs && for f in src/*.mjs; do node --check "$f"; done && mkdir -p /app/dados && chown -R node:node /app
USER node
EXPOSE 3000
VOLUME ["/app/dados"]
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/saude || exit 1
CMD ["node", "--max-old-space-size=512", "servidor.mjs"]
