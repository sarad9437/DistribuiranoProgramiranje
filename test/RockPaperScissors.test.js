const { expect } = require("chai");
const { ethers } = require("hardhat");
const Move = { NONE: 0, ROCK: 1, PAPER: 2, SCISSORS: 3 };


function computeCommitHash(move, salt, playerAddress) {
  return ethers.solidityPackedKeccak256(
    ["uint8", "uint256", "address"],
    [move, salt, playerAddress]
  );
}

describe("RockPaperScissors", function () {
  const STAKE = ethers.parseEther("1.0");
  const COMMIT_WINDOW = 3600;
  const REVEAL_WINDOW = 3600;

  let contract;
  let player1, player2, stranger;

  beforeEach(async function () {
    [player1, player2, stranger] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("RockPaperScissors");
    contract = await Factory.deploy(STAKE, COMMIT_WINDOW, REVEAL_WINDOW);
    await contract.waitForDeployment();
  });

  describe("Pridruzivanje igri (joinGame)", function () {
    it("dozvoljava dvojici razlicitih igraca da se pridruze uz tacan ulog", async function () {
      await expect(contract.connect(player1).joinGame({ value: STAKE }))
        .to.emit(contract, "PlayerJoined")
        .withArgs(player1.address, 1);

      await expect(contract.connect(player2).joinGame({ value: STAKE }))
        .to.emit(contract, "PlayerJoined")
        .withArgs(player2.address, 2);

      expect(await contract.phase()).to.equal(1);
    });

    it("odbija pridruzivanje sa pogresnim iznosom uloga", async function () {
      await expect(
        contract.connect(player1).joinGame({ value: ethers.parseEther("0.5") })
      ).to.be.revertedWith("RPS: mora se uplatiti tacan iznos uloga");
    });

    it("ne dozvoljava treceg igraca kada je igra vec popunjena", async function () {
      await contract.connect(player1).joinGame({ value: STAKE });
      await contract.connect(player2).joinGame({ value: STAKE });
      await expect(
        contract.connect(stranger).joinGame({ value: STAKE })
      ).to.be.revertedWith("RPS: nije dozvoljeno u trenutnoj fazi igre");
    });

    it("ne dozvoljava da isti nalog igra i za Igraca 1 i za Igraca 2", async function () {
      await contract.connect(player1).joinGame({ value: STAKE });

      await expect(
        contract.connect(player1).joinGame({ value: STAKE })
      ).to.be.revertedWith("RPS: ne mozete igrati sami protiv sebe");
    });
  });

  describe("Ceo tok igre (commit -> reveal -> isplata)", function () {
    beforeEach(async function () {
      await contract.connect(player1).joinGame({ value: STAKE });
      await contract.connect(player2).joinGame({ value: STAKE });
    });

    it("Igrac 1 pobedjuje: ROCK protiv SCISSORS", async function () {
      const salt1 = 111n;
      const salt2 = 222n;

      const hash1 = computeCommitHash(Move.ROCK, salt1, player1.address);
      const hash2 = computeCommitHash(Move.SCISSORS, salt2, player2.address);

      await contract.connect(player1).commitMove(hash1);
      await contract.connect(player2).commitMove(hash2);

      expect(await contract.phase()).to.equal(2); 

      await contract.connect(player1).revealMove(Move.ROCK, salt1);

      const balanceBefore = await ethers.provider.getBalance(player1.address);

      const tx = await contract.connect(player2).revealMove(Move.SCISSORS, salt2);
      await expect(tx)
        .to.emit(contract, "GameFinished")
        .withArgs(player1.address, STAKE * 2n);

      const balanceAfter = await ethers.provider.getBalance(player1.address);
      
      expect(balanceAfter - balanceBefore).to.equal(STAKE * 2n);

      expect(await contract.phase()).to.equal(3); 
    });

    it("Igrac 2 pobedjuje: PAPER protiv ROCK", async function () {
      const salt1 = 1n;
      const salt2 = 2n;

      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, salt1, player1.address));
      await contract
        .connect(player2)
        .commitMove(computeCommitHash(Move.PAPER, salt2, player2.address));

      await contract.connect(player1).revealMove(Move.ROCK, salt1);

      await expect(contract.connect(player2).revealMove(Move.PAPER, salt2))
        .to.emit(contract, "GameFinished")
        .withArgs(player2.address, STAKE * 2n);
    });

    it("remi (isti potez) vraca ulog obojici igraca", async function () {
      const salt1 = 5n;
      const salt2 = 9n;

      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.PAPER, salt1, player1.address));
      await contract
        .connect(player2)
        .commitMove(computeCommitHash(Move.PAPER, salt2, player2.address));

      await contract.connect(player1).revealMove(Move.PAPER, salt1);

      await expect(contract.connect(player2).revealMove(Move.PAPER, salt2)).to.emit(
        contract,
        "GameTied"
      );
    });
  });

  describe("Zastita od varanja (sigurnost commit-reveal seme)", function () {
    beforeEach(async function () {
      await contract.connect(player1).joinGame({ value: STAKE });
      await contract.connect(player2).joinGame({ value: STAKE });
    });

    it("odbija reveal ako se potez ne poklapa sa ranije poslatim hesom", async function () {
      const salt1 = 42n;
      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, salt1, player1.address));

      await contract
        .connect(player2)
        .commitMove(computeCommitHash(Move.SCISSORS, 7n, player2.address));

      await expect(
        contract.connect(player1).revealMove(Move.PAPER, salt1)
      ).to.be.revertedWith("RPS: hes se ne poklapa - pogresan potez ili salt");
    });

    it("odbija reveal sa pogresnim salt-om, cak i za ispravan potez", async function () {
      const correctSalt = 100n;
      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, correctSalt, player1.address));
      await contract
        .connect(player2)
        .commitMove(computeCommitHash(Move.SCISSORS, 7n, player2.address));

      const wrongSalt = 999n;
      await expect(
        contract.connect(player1).revealMove(Move.ROCK, wrongSalt)
      ).to.be.revertedWith("RPS: hes se ne poklapa - pogresan potez ili salt");
    });

    it("ne dozvoljava dupli commit od strane istog igraca", async function () {
      const hash = computeCommitHash(Move.ROCK, 1n, player1.address);
      await contract.connect(player1).commitMove(hash);

      await expect(
        contract.connect(player1).commitMove(hash)
      ).to.be.revertedWith("RPS: potez je vec poslat (commit)");
    });

    it("sprecava 'krađu' tudjeg commit hes-a (hash ukljucuje adresu igraca)", async function () {
      const salt = 123n;
      const hashPlayer1 = computeCommitHash(Move.ROCK, salt, player1.address);

      await contract.connect(player1).commitMove(hashPlayer1);

      await contract.connect(player2).commitMove(hashPlayer1);

      await contract.connect(player1).revealMove(Move.ROCK, salt);

      await expect(
        contract.connect(player2).revealMove(Move.ROCK, salt)
      ).to.be.revertedWith("RPS: hes se ne poklapa - pogresan potez ili salt");
    });
  });

  describe("Timeout mehanizmi (zastita od 'zamrzavanja' sredstava)", function () {
    beforeEach(async function () {
      await contract.connect(player1).joinGame({ value: STAKE });
      await contract.connect(player2).joinGame({ value: STAKE });
    });

    it("dozvoljava povlacenje celog uloga ako protivnik ne posalje commit na vreme", async function () {
      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, 1n, player1.address));

      await ethers.provider.send("evm_increaseTime", [COMMIT_WINDOW + 1]);
      await ethers.provider.send("evm_mine", []);

      await expect(
        contract.connect(player1).claimTimeoutDuringCommit()
      )
        .to.emit(contract, "GameFinished")
        .withArgs(player1.address, STAKE * 2n);
    });

    it("odbija timeout poziv pre isteka roka", async function () {
      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, 1n, player1.address));

      await expect(
        contract.connect(player1).claimTimeoutDuringCommit()
      ).to.be.revertedWith("RPS: rok za commit fazu jos nije istekao");
    });

    it("dozvoljava povlacenje uloga ako protivnik ne otkrije potez na vreme", async function () {
      await contract
        .connect(player1)
        .commitMove(computeCommitHash(Move.ROCK, 1n, player1.address));
      await contract
        .connect(player2)
        .commitMove(computeCommitHash(Move.SCISSORS, 2n, player2.address));

      await contract.connect(player1).revealMove(Move.ROCK, 1n);

      await ethers.provider.send("evm_increaseTime", [REVEAL_WINDOW + 1]);
      await ethers.provider.send("evm_mine", []);

      await expect(
        contract.connect(player1).claimTimeoutDuringReveal()
      )
        .to.emit(contract, "GameFinished")
        .withArgs(player1.address, STAKE * 2n);
    });
  });

  describe("Kontrola pristupa", function () {
    it("ne dozvoljava trecim licima da pozivaju commitMove", async function () {
      await contract.connect(player1).joinGame({ value: STAKE });
      await contract.connect(player2).joinGame({ value: STAKE });

      await expect(
        contract
          .connect(stranger)
          .commitMove(computeCommitHash(Move.ROCK, 1n, stranger.address))
      ).to.be.revertedWith("RPS: samo prijavljeni igraci mogu pozvati ovu funkciju");
    });
  });
});
