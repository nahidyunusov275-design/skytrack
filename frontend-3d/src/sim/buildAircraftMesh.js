import * as THREE from 'three';

export function buildAircraftMesh(accentColor) {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.32,
    metalness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.38,
    metalness: 0.3,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.5,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.95,
  });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.22, 17, 24), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.42, 4.4, 24), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -10.7);
  group.add(nose);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.95, 3.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85 })
  );
  canopy.position.set(0, 1.15, -6.4);
  group.add(canopy);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(25, 0.36, 4.4), hullMat);
  wings.position.set(0, -0.1, -0.8);
  wings.castShadow = true;
  group.add(wings);

  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 4.4), trimMat);
    tip.position.set(side * 11.9, -0.1, -0.8);
    group.add(tip);

    const sharklet = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.7, 1.4), trimMat);
    sharklet.position.set(side * 12.6, 0.75, 0.3);
    group.add(sharklet);
  }

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.25, 2.3), hullMat);
  hStab.position.set(0, 0.4, 7.1);
  group.add(hStab);

  const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.2, 3.6), trimMat);
  vTail.position.set(0, 2.7, 6.8);
  group.add(vTail);

  const fans = [];
  for (const side of [-1, 1]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.92, 5.0, 18), trimMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(side * 6.4, -1.35, -1.4);
    group.add(nacelle);

    const fan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.86, 0.25, 12),
      darkMat
    );
    fan.rotation.x = Math.PI / 2;
    fan.position.set(side * 6.4, -1.35, -3.8);
    group.add(fan);
    fans.push(fan);
  }

  const gearGroup = new THREE.Group();
  const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 10), darkMat);
  noseStrut.position.set(0, -2.1, -6.2);
  gearGroup.add(noseStrut);

  const noseWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.5, 14), tireMat);
  noseWheel.rotation.z = Math.PI / 2;
  noseWheel.position.set(0, -3.1, -6.2);
  gearGroup.add(noseWheel);

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.5, 10), darkMat);
    strut.position.set(side * 3.4, -2.2, 0.6);
    gearGroup.add(strut);

    for (const zOff of [0.2, 1.3]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.6, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 3.4, -3.25, zOff);
      gearGroup.add(wheel);
    }
  }
  group.add(gearGroup);

  const redLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  );
  redLight.position.set(-12.7, -0.1, -0.8);
  group.add(redLight);

  const greenLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x34c759 })
  );
  greenLight.position.set(12.7, -0.1, -0.8);
  group.add(greenLight);

  const beaconLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff2d55 })
  );
  beaconLight.position.set(0, 1.55, 0.5);
  group.add(beaconLight);

  return { group, fans, gearGroup, beaconLight };
}