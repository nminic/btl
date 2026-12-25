#!/usr/bin/env bash
# PROBE ONLY. The backend suite inside a virtual machine of its own, whose clock is moved by clock.sh:
# the runner outside keeps the real day, so its talk with GitHub does not meet an expired certificate.
#   vm.sh "<YYYY-MM-DD HH:MM, Europe/Belgrade>"
set -eux
at="$1"
sudo chmod 666 /dev/kvm
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends qemu-system-x86 qemu-utils cloud-image-utils seabios ipxe-qemu > /dev/null
work=$(mktemp -d); cd "$work"
curl -fsSL -o disk.img https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img
qemu-img resize disk.img 30G
ssh-keygen -q -t ed25519 -N '' -f key
printf '#cloud-config\nusers:\n  - name: probe\n    sudo: ALL=(ALL) NOPASSWD:ALL\n    shell: /bin/bash\n    ssh_authorized_keys:\n      - %s\n' "$(cat key.pub)" > user-data
echo 'instance-id: probe' > meta-data
cloud-localds seed.img user-data meta-data
qemu-system-x86_64 -enable-kvm -cpu host -smp "$(nproc)" -m 12G -display none -serial file:serial.log \
  -drive file=disk.img,if=virtio,cache=unsafe -drive file=seed.img,if=virtio,format=raw \
  -nic user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:2222-:22 -daemonize
opt=(-i key -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR -o ServerAliveInterval=30)
in_vm() { ssh "${opt[@]}" -p 2222 probe@127.0.0.1 "$@"; }
for _ in $(seq 60); do in_vm true && break; sleep 5; done
in_vm 'sudo cloud-init status --wait || true; sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 docker-buildx openjdk-21-jdk-headless > /dev/null && sudo usermod -aG docker probe; java -version; docker compose version'
docker save postgres:18 eclipse-temurin:21-jre nginx:1.29-alpine | in_vm 'sudo docker load'
tar -C "$HOME" -cf - .m2 | in_vm 'tar -xf -'
tar -C "$GITHUB_WORKSPACE" --exclude=node_modules -cf - . | in_vm 'mkdir -p w && tar -C w -xf -'
in_vm 'sudo tee /usr/local/bin/node > /dev/null && sudo chmod +x /usr/local/bin/node' < "$(command -v node)"
code=0
# TZ is said, because a runner of GitHub is UTC and the machine here has to be the same.
in_vm "sudo timedatectl set-timezone Etc/UTC; cd w/backend && chmod +x mvnw && TESTCONTAINERS_RYUK_DISABLED=true CI=true GITHUB_WORKSPACE=/home/probe/w bash ../.github/probe/clock.sh system '$at' ./mvnw --batch-mode -o verify -Dmaven.test.failure.ignore=true" || code=$?
in_vm 'cd w && cp -r backend/target/surefire-reports probe-out/ && tar -cf - probe-out' | tar -C "$GITHUB_WORKSPACE" -xf - || true
echo "real clock of the runner: $(date -Is)"
exit "$code"
