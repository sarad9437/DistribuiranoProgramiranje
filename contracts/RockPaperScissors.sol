// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract RockPaperScissors {
    enum Move {
        NONE,
        ROCK,
        PAPER,
        SCISSORS
    }

    enum Phase {
        WAITING_FOR_PLAYERS,
        COMMIT,
        REVEAL,
        FINISHED
    }

    struct PlayerInfo {
        address addr;
        bytes32 commitHash;
        Move revealedMove;
        bool hasCommitted;
        bool hasRevealed;
    }

    uint256 public immutable stake;
    uint256 public immutable commitDeadline;
    uint256 public immutable revealDeadline;

    uint256 public commitStartTime;
    uint256 public revealStartTime;

    Phase public phase;

    PlayerInfo public player1;
    PlayerInfo public player2;

    event PlayerJoined(address indexed player, uint8 slot);
    event MoveCommitted(address indexed player);
    event MoveRevealed(address indexed player, Move move);
    event GameFinished(address winner, uint256 payout);
    event GameTied(uint256 refundPerPlayer);

    modifier onlyPlayers() {
        require(
            msg.sender == player1.addr || msg.sender == player2.addr,
            "RPS: samo prijavljeni igraci mogu pozvati ovu funkciju"
        );
        _;
    }

    modifier inPhase(Phase expected) {
        require(phase == expected, "RPS: nije dozvoljeno u trenutnoj fazi igre");
        _;
    }

    constructor(uint256 _stake, uint256 _commitWindow, uint256 _revealWindow) {
        require(_stake > 0, "RPS: ulog mora biti veci od nule");
        require(_commitWindow > 0 && _revealWindow > 0, "RPS: rokovi moraju biti pozitivni");

        stake = _stake;
        commitDeadline = _commitWindow;
        revealDeadline = _revealWindow;
        phase = Phase.WAITING_FOR_PLAYERS;
    }

    function joinGame() external payable inPhase(Phase.WAITING_FOR_PLAYERS) {
        require(msg.value == stake, "RPS: mora se uplatiti tacan iznos uloga");

        if (player1.addr == address(0)) {
            require(msg.sender != player2.addr, "RPS: vec ste prijavljeni");
            player1.addr = msg.sender;
            emit PlayerJoined(msg.sender, 1);
        } else if (player2.addr == address(0)) {
            require(msg.sender != player1.addr, "RPS: ne mozete igrati sami protiv sebe");
            player2.addr = msg.sender;
            emit PlayerJoined(msg.sender, 2);

            phase = Phase.COMMIT;
            commitStartTime = block.timestamp;
        } else {
            revert("RPS: igra je vec popunjena sa dva igraca");
        }
    }

    function commitMove(bytes32 _commitHash) external onlyPlayers inPhase(Phase.COMMIT) {
        PlayerInfo storage p = _storageOf(msg.sender);
        require(!p.hasCommitted, "RPS: potez je vec poslat (commit)");

        p.commitHash = _commitHash;
        p.hasCommitted = true;
        emit MoveCommitted(msg.sender);

        if (player1.hasCommitted && player2.hasCommitted) {
            phase = Phase.REVEAL;
            revealStartTime = block.timestamp;
        }
    }

    function revealMove(Move _move, uint256 _salt) external onlyPlayers inPhase(Phase.REVEAL) {
        require(_move != Move.NONE, "RPS: potez mora biti ROCK, PAPER ili SCISSORS");

        PlayerInfo storage p = _storageOf(msg.sender);
        require(p.hasCommitted, "RPS: nemate poslat commit za otkrivanje");
        require(!p.hasRevealed, "RPS: potez je vec otkriven");

        bytes32 computedHash = keccak256(abi.encodePacked(_move, _salt, msg.sender));
        require(computedHash == p.commitHash, "RPS: hes se ne poklapa - pogresan potez ili salt");

        p.revealedMove = _move;
        p.hasRevealed = true;
        emit MoveRevealed(msg.sender, _move);

        if (player1.hasRevealed && player2.hasRevealed) {
            _resolveGame();
        }
    }

    function claimTimeoutDuringCommit() external onlyPlayers inPhase(Phase.COMMIT) {
        require(
            block.timestamp > commitStartTime + commitDeadline,
            "RPS: rok za commit fazu jos nije istekao"
        );

        bool p1Committed = player1.hasCommitted;
        bool p2Committed = player2.hasCommitted;

        require(!(p1Committed && p2Committed), "RPS: oba igraca su vec commit-ovala");

        phase = Phase.FINISHED;

        if (p1Committed && !p2Committed) {
            _payout(player1.addr, stake * 2);
        } else if (p2Committed && !p1Committed) {
            _payout(player2.addr, stake * 2);
        } else {
            _refundBoth();
        }
    }

    function claimTimeoutDuringReveal() external onlyPlayers inPhase(Phase.REVEAL) {
        require(
            block.timestamp > revealStartTime + revealDeadline,
            "RPS: rok za reveal fazu jos nije istekao"
        );

        bool p1Revealed = player1.hasRevealed;
        bool p2Revealed = player2.hasRevealed;

        require(!(p1Revealed && p2Revealed), "RPS: oba igraca su vec otkrila poteze");

        phase = Phase.FINISHED;

        if (p1Revealed && !p2Revealed) {
            _payout(player1.addr, stake * 2);
        } else if (p2Revealed && !p1Revealed) {
            _payout(player2.addr, stake * 2);
        } else {
            _refundBoth();
        }
    }

    function _resolveGame() private {
        phase = Phase.FINISHED;

        Move m1 = player1.revealedMove;
        Move m2 = player2.revealedMove;

        if (m1 == m2) {
            _refundBoth();
            return;
        }

        bool player1Wins = (m1 == Move.ROCK && m2 == Move.SCISSORS) ||
            (m1 == Move.SCISSORS && m2 == Move.PAPER) ||
            (m1 == Move.PAPER && m2 == Move.ROCK);

        address winner = player1Wins ? player1.addr : player2.addr;
        _payout(winner, stake * 2);
    }

    function _payout(address winner, uint256 amount) private {
        emit GameFinished(winner, amount);
        (bool success, ) = payable(winner).call{value: amount}("");
        require(success, "RPS: prenos sredstava pobedniku nije uspeo");
    }

    function _refundBoth() private {
        emit GameTied(stake);
        (bool s1, ) = payable(player1.addr).call{value: stake}("");
        (bool s2, ) = payable(player2.addr).call{value: stake}("");
        require(s1 && s2, "RPS: povracaj uloga jednom od igraca nije uspeo");
    }

    function _storageOf(address who) private view returns (PlayerInfo storage) {
        if (who == player1.addr) {
            return player1;
        }
        return player2;
    }

    function computeCommitHash(Move _move, uint256 _salt, address _player)
        external
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(_move, _salt, _player));
    }
}
