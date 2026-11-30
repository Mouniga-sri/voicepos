# VoicePOS — zero-dependency Node.js app (no npm install, no API keys)
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY data/menu.json ./data/menu.json
EXPOSE 4310
CMD ["node", "server.js"]
