FROM --platform=linux/amd64 node:lts
WORKDIR /usr/src/app
COPY package.json package-lock.json ./
COPY . .
EXPOSE 8081

# Install node modules  --omit=dev  --only=production
ARG DOCKER_TOKEN=eC7p4C2gD3kwmo_hjTfMe286MQp1OjFjZwk.01.0z0fiq2i7
RUN npm config set -- //gitlab.laputa.veracode.io/v4/packages/npm/:_authToken=${DOCKER_TOKEN}
RUN npm config set @repo-tools:registry https://gitlab.laputa.veracode.io/v4/packages/npm/
RUN npm ci

# Build the app
RUN npm run build
ENV NODE_ENV="production"
CMD [ "npm", "start" ]
