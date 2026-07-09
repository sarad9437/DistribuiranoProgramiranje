const hre = require("hardhat");

function separator(title) {
  console.log("\n" + "=".repeat(60));
  console.log(title);
  console.log("=".repeat(60));
}

async function main() {
  const { ethers } = hre;

  const Move = { ROCK: 1, PAPER: 2, SCISSORS: 3 };
  const moveName = { 1: "KAMEN", 2: "PAPIR", 3: "MAKAZE" };

  const [deployer, p1, p2] = await ethers.getSigners();

  separator("Korak 1: Postavljanje ugovora");

  const STAKE = ethers.parseEther("1.0");

  const Factory = await ethers.getContractFactory("RockPaperScissors");
  const contract = await Factory.deploy(STAKE, 3600, 3600);
  await contract.waitForDeployment();

  console.log("Ugovor postavljen na:", await contract.getAddress());
  console.log("Ulog po igracu:", ethers.formatEther(STAKE), "ETH");

  separator("Korak 2: Igraci se pridruzuju");

  await (await contract.connect(p1).joinGame({ value: STAKE })).wait();
  console.log("Igrac 1 se pridruzio i uplatio 1 ETH.");

  await (await contract.connect(p2).joinGame({ value: STAKE })).wait();
  console.log("Igrac 2 se pridruzio i uplatio 1 ETH.");

  separator("Korak 3: Igraci biraju poteze i salju commit");

  const move1 = Move.ROCK;
  const salt1 = BigInt(Math.floor(Math.random() * 1000000));

  const move2 = Move.SCISSORS;
  const salt2 = BigInt(Math.floor(Math.random() * 1000000));

  console.log("Igrac 1 tajno bira:", moveName[move1]);
  console.log("Igrac 2 tajno bira:", moveName[move2]);

  const hash1 = ethers.solidityPackedKeccak256(
    ["uint8", "uint256", "address"],
    [move1, salt1, p1.address]
  );
  const hash2 = ethers.solidityPackedKeccak256(
    ["uint8", "uint256", "address"],
    [move2, salt2, p2.address]
  );

  console.log("\nIgrac 1 salje hes:", hash1.slice(0, 18) + "...");
  await (await contract.connect(p1).commitMove(hash1)).wait();

  console.log("Igrac 2 salje hes:", hash2.slice(0, 18) + "...");
  await (await contract.connect(p2).commitMove(hash2)).wait();

  console.log("\nOba hesa poslata. Niko ne zna sta je drugi odigrao!");

  separator("Korak 4: Igraci otkrivaju poteze (reveal)");

  console.log("Igrac 1 otkriva:", moveName[move1]);
  await (await contract.connect(p1).revealMove(move1, salt1)).wait();

  console.log("Igrac 2 otkriva:", moveName[move2]);
  const tx = await contract.connect(p2).revealMove(move2, salt2);
  const receipt = await tx.wait();

  separator("Rezultat");

  const iface = contract.interface;

  for (const log of receipt.logs) {
    let parsed;
    try { parsed = iface.parseLog(log); } catch { continue; }

    if (parsed.name === "GameFinished") {
      const winner = parsed.args[0] === p1.address ? "Igrac 1" : "Igrac 2";
      console.log(`Pobednik: ${winner}!`);
      console.log(`Osvojeno: ${ethers.formatEther(parsed.args[1])} ETH`);
    }

    if (parsed.name === "GameTied") {
      console.log("Isti znak! Oba igraca vracen ulog.");
    }
  }

  console.log(`\nIgrac 1: ${moveName[move1]}, Igrac 2: ${moveName[move2]}`);
  console.log("KAMEN > MAKAZE > PAPIR > KAMEN\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
