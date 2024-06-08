FROM node:20-alpine

# install curl for AWS health check
RUN apk add --no-cache curl

# install curl for AWS health check
RUN apk add --no-cache curl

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