// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal target used by local tests and CLI demos.
contract MockTarget {
    uint256 public value;

    function setValue(uint256 v) external payable {
        value = v;
    }

    function boom() external pure {
        revert("boom");
    }
}
