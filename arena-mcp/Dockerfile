# Arena MCP — MCP Server
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --production

COPY dist/ ./dist/

EXPOSE 9762

CMD ["node", "dist/index.js"]
