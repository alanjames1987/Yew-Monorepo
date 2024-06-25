FROM ubuntu:24.04

RUN apt-get update && \
  apt-get install -y nodejs && \
  apt-get install -y npm

WORKDIR /www

COPY package.json package.json
COPY package-lock.json package-lock.json

RUN npm install

COPY . .

RUN npm run build

EXPOSE 8443

CMD [ "npm", "run", "preview" ]
