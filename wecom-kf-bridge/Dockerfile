FROM node:20-alpine
WORKDIR /app
COPY server.js test.js ./
ENV PORT=8790 DATA_DIR=/app/data
VOLUME /app/data
EXPOSE 8790
CMD ["node", "server.js"]
