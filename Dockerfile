# New Bill — zero-dependency Node.js app (no npm install; an OpenRouter key is optional)
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY data/menu.json data/menu.sample.json ./data/
EXPOSE 4310
CMD ["node", "server.js"]
