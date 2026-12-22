# Crab Track
> [!CAUTION]
> This project is currently in active development and shouldn't be used with real data.
Crab Track is a home and technology asset tracker built specifically for my own personal use.  At this point, the application does not support any type of customization and is not recommended for use beyond testing.

## Docker Compose
```
services:
  crabtrack:
    image: codeberg.org/kbart/crabtrack:latest
    container_name: crabtrack
    restart: unless-stopped
    ports:
      - "10000:10000"
    volumes:
      - ./data:/data
    environment:
      - DATABASE_URL=sqlite:////data/inventory.db
      - UPLOAD_DIR=/data/uploads
```
