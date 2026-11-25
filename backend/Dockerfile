FROM node:24-bookworm
WORKDIR /app

COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run db:generate && npm run build

USER node
EXPOSE 4000
CMD ["npm", "start"]
