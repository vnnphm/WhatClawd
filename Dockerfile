FROM node:22

WORKDIR /app

ENV NODE_ENV=development

RUN chown node:node /app

COPY --chown=node:node package.json package-lock.json ./

USER node

RUN npm ci

COPY --chown=node:node . .

EXPOSE 3000

CMD ["./node_modules/.bin/tsx", "watch", "src/server.ts"]
