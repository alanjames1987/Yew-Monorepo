FROM node:20-alpine

ENV PORT_HTTP 8443

WORKDIR /api

COPY nodemon.json nodemod.json
COPY package.json package.json
COPY package-lock.json package-lock.json
COPY tsconfig.build.json tsconfig.build.json
COPY tsconfig.json tsconfig.json
COPY tslint.json tslint.json
COPY src src

COPY firebase.json firebase.json

# install all node modules for the build process
# RUN npm ci --only=production \
RUN \
	npm i \
	&& \
	npm run build:prod \
	&& \
	npm prune --production

# remove unneeded files for production
RUN \
	rm \
		package-lock.json \
		tsconfig.build.json \
		tsconfig.json \
		tslint.json \
	&& \
	rm -rf src

EXPOSE 8443

CMD [ "npm", "run", "start:prod" ]