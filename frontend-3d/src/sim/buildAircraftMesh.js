import * as THREE from 'three';

export function buildAircraftMesh(accentColor) {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.35,
    metalness: 0.32,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.6,
    metalness: 0.55,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.95,
  });

  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(1.42, 14.5, 12, 24), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  const bellyStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(1.44, 1.44, 15.5, 24, 1, true),
    trimMat
  );
  bellyStripe.rotation.x = Math.PI / 2;
  bellyStripe.scale.set(1, 0.28, 1);
  bellyStripe.position.y = -0.55;
  group.add(bellyStripe);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.88, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.9 })
  );
  canopy.position.set(0, 1.12, -6.5);
  group.add(canopy);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -2.6);
  wingShape.lineTo(12.2, -0.4);
  wingShape.lineTo(12.2, 1.8);
  wingShape.lineTo(0, 3.1);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, hullMat);
    wing.scale.x = side;
    wing.position.set(0, 0.05, 0);
    wing.castShadow = true;
    wing.receiveShadow = true;
    group.add(wing);

    const sharklet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.8, 1.45), trimMat);
    sharklet.position.set(side * 12.25, 0.85, 0.7);
    sharklet.rotation.x = -0.25;
    group.add(sharklet);
  }

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.24, 2.2), hullMat);
  hStab.position.set(0, 0.45, 7.3);
  hStab.castShadow = true;
  group.add(hStab);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(3.8, 0);
  tailShape.lineTo(5.6, 5.2);
  tailShape.lineTo(2.4, 5.2);
  tailShape.closePath();

  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  tailGeo.rotateY(-Math.PI / 2);

  const vTail = new THREE.Mesh(tailGeo, trimMat);
  vTail.position.set(0.18, 0.6, 4.4);
  vTail.castShadow = true;
  group.add(vTail);

  const fans = [];
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 2.2), hullMat);
    pylon.position.set(side * 4.5, -0.55, -1.0);
    group.add(pylon);

    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.86, 4.9, 20), trimMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(side * 6.3, -1.25, -1.4);
    nacelle.castShadow = true;
    group.add(nacelle);

    const intake = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.14, 10, 24), hullMat);
    intake.position.set(side * 6.3, -1.25, -3.85);
    group.add(intake);

    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.25, 12), darkMat);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(side * 6.3, -1.25, -3.72);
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
  redLight.position.set(-12.3, 0.05, 0.7);
  group.add(redLight);

  const greenLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x34c759 })
  );
  greenLight.position.set(12.3, 0.05, 0.7);
  group.add(greenLight);

  const beaconLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff2d55 })
  );
  beaconLight.position.set(0, 1.55, 0.5);
  group.add(beaconLight);

  return { group, fans, gearGroup, beaconLight };
}