// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/// @notice Official Pharos sponsor interface (Atlantic v0.19.0).
/// Selector: willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) = 0x1e0cf379
interface ISponsor {
    struct Call {
        address to;
        uint256 value;
        bytes data;
    }

    struct PaymentContext {
        uint256 chainId;
        address sender;
        uint64 nonce;
        uint64 gasLimit;
        uint256 maxFeePerGas;
        uint256 effectivePriorityFeePerGas;
        Call[] calls;
        bytes payerData;
    }

    function willPay(PaymentContext calldata ctx) external returns (bool);
}
