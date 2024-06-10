# currently using Ubuntu 24.04 because of the mongodb-memory-server
# TODO: use a smaller image in the future when we can optimize it
# FROM ubuntu:24.04

# RUN apt-get update && \
#   apt-get install -y curl && \
#   apt-get install -y nodejs && \
#   apt-get install -y npm

FROM node:20

# FROM node:20-alpine

# RUN apk add --no-cache curl

WORKDIR /api

COPY package.json package.json
COPY package-lock.json package-lock.json
COPY tsconfig.build.json tsconfig.build.json
COPY tsconfig.json tsconfig.json
COPY src src

# install all node modules for the build process
# RUN npm ci --only=production \
RUN \
	npm i \
	&& \
	npm run build \
	&& \
	npm prune --production

# remove unneeded files for production
RUN \
	rm \
		package-lock.json \
		tsconfig.build.json \
		tsconfig.json \
	&& \
	rm -rf src

EXPOSE 8443

CMD [ "npm", "run", "start:prod" ]