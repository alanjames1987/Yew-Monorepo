FROM node:18.17.1-alpine

WORKDIR /www

COPY package*.json ./

RUN npm install

COPY . .

RUN npm run build

EXPOSE 8443

CMD [ "npm", "run", "preview" ]
