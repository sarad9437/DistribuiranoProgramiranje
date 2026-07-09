
const hre = require("hardhat");

async function main() {
  const STAKE = hre.ethers.parseEther("0.01");
  const COMMIT_WINDOW_SECONDS = 60 * 60; 
  const REVEAL_WINDOW_SECONDS = 60 * 60;

  const RockPaperScissors = await hre.ethers.getContractFactory("RockPaperScissors");
  const contract = await RockPaperScissors.deploy(
    STAKE,
    COMMIT_WINDOW_SECONDS,
    REVEAL_WINDOW_SECONDS
  );

  await contract.waitForDeployment();

  console.log("RockPaperScissors je postavljen na adresu:", await contract.getAddress());
  console.log("Ulog po igracu (wei):", STAKE.toString());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
