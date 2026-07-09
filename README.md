# Rock-Paper-Scissors — Pametni ugovor sa commit-reveal semom

Domaci 2 iz predmeta Konkurentno i distribuirano programiranje.

## Opis

Igra kamen-papir-makaze za dva igraca na Ethereum blockchain-u.
Koristi commit-reveal semu kako bi se sprecilo varanje na javnom sistemu.

## Kako radi

1. Oba igraca se pridruzuju i uplacuju jednak ulog.
2. Svaki igrac salje kriptografski hes svog poteza (COMMIT faza).
3. Kada oba igraca posalju hes, otkrivaju prave poteze (REVEAL faza).
4. Ugovor proverava da se hesevi poklapaju i odredjuje pobednika.

## Struktura

```
contracts/RockPaperScissors.sol (pametni ugovor)
test/RockPaperScissors.test.js  (testovi)
scripts/deploy.js               (skripta za postavljanje)
hardhat.config.js               (konfiguracija)
```

## Pokretanje

```bash
npm install
npx hardhat compile
npx hardhat test
```
