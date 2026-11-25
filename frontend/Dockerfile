FROM node:24-bookworm
WORKDIR /app

COPY package*.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
RUN npm run build && chown -R node:node .next

USER node
EXPOSE 3000
CMD ["npm", "start"]
