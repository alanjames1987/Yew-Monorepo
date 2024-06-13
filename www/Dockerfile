FROM node:20-alpine

WORKDIR /www

COPY package.json package-lock.json ./

RUN npm install

COPY . .

RUN npm run build

EXPOSE 8443

CMD [ "npm", "run", "start" ]
