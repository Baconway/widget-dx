FROM node:alpine

WORKDIR /WidgetApp

COPY package*.json .

RUN npm install

COPY . .

CMD [ "npm", "start" ]