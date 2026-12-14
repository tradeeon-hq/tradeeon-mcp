# Runs the Tradeeon MCP server over stdio. No API key or secrets needed.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY index.js ./
USER node
ENTRYPOINT ["node", "index.js"]
