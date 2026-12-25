# Alternative LAN installation

Use either the template or this command, never both and never alongside the production Arcane project on the same server. Build from the repository root on amd64. Check that TCP 8472 is free and set LAN_IP to the private IPv4 address.

```sh
docker build --pull -t reframe:1.1.0 .
docker run -d --name reframe --restart unless-stopped --network bridge \
 -p "${LAN_IP:?}:8472:8080" --read-only --cap-drop ALL \
 --security-opt no-new-privileges=true --tmpfs /tmp:rw,noexec,nosuid,nodev,size=1g,mode=1777 \
 --memory=3g --cpus=2 --pids-limit=128 -e ALLOWED_ORIGINS="http://${LAN_IP}:8472" reframe:1.1.0
curl -fsS "http://${LAN_IP}:8472/api/health"
```

For the UI copy reframe.xml to /boot/config/plugins/dockerMan/templates-user/my-reframe.xml and select it in Docker → Add Container. Enter the precise LAN origin including port. The GUI may bind all interfaces. Limit ingress by firewall to trusted clients. Never forward the port. Rebuild with a new version and retain the prior tag and template for rollback. For uninstall stop and remove only the Reframe container and unneeded Reframe image tags after approval. There is no photo volume.
