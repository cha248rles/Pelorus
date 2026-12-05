# Firebase Auth emulator for local development: local sign-in with no
# Firebase account. Accounts are saved in the firebase-data volume.
FROM node:24-slim

RUN npm install -g firebase-tools@15.38.1 \
    # Download the emulator UI (http://localhost:4000) at build time, not at every start.
    && firebase setup:emulators:ui \
    && npm cache clean --force

WORKDIR /firebase
COPY firebase.json start.sh ./
ENV PROJECT_ID=demo-application-tracker
EXPOSE 9099 4000
CMD ["sh", "start.sh"]
