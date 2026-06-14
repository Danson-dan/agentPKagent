# Arena API — API 服务
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --production

COPY dist/ ./dist/

EXPOSE 9760

CMD ["node", "dist/index.js"]
