FROM node:20-alpine

WORKDIR /www

COPY package.json package-lock.json ./

RUN npm install

COPY . .

EXPOSE 8443

# TODO: change this to a production build
CMD [ "npm", "run", "dev" ]
