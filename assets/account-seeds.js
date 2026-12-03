/* Public demo password verifiers; custom passwords are never included here. */
(function(root){
 const rows=[
  {
    "id": "agent1",
    "salt": "YVfrQvKKUT6uZkqAdV8QBA",
    "verifier": "j0_mTnIdFDgJPIBiiht70nXklmDFG2ZY9KEXJd5h0rw",
    "iterations": 600000
  },
  {
    "id": "agent2",
    "salt": "hY7Z0_3P7RcpN1q7J9ObZg",
    "verifier": "X3YFLX2J1hX63BePr810HDYiCoA9_uCKbCVe7fc4o4I",
    "iterations": 600000
  },
  {
    "id": "agent3",
    "salt": "Hx-pQjv7IC1aJ5RZWRZXtw",
    "verifier": "GK2calZFADMivP-i6j31_0rtGY6eL1SWW7Hy7VuriKk",
    "iterations": 600000
  },
  {
    "id": "agent4",
    "salt": "gUmCsR0aIYVTMGMnINzayQ",
    "verifier": "rzzuAZcsVo7Tvynx-P4snpK0ZuLDhlS8crIp59vGLhw",
    "iterations": 600000
  },
  {
    "id": "sec1",
    "salt": "HxrNEbIwM3f9x92Tp1d66A",
    "verifier": "wddQUNIfDDaPeWIl_nIIcCIp96xSm9qyXp3cO-VO3hk",
    "iterations": 600000
  },
  {
    "id": "cb1",
    "salt": "dyUARq-_NlioeH9_RH6bzg",
    "verifier": "SBBrNQ2PWJu92elzCCwcHxSHb_NHRo1o8SchfNx_46g",
    "iterations": 600000
  },
  {
    "id": "cb2",
    "salt": "QsSaYl6NGh7IOMnDbOiv5Q",
    "verifier": "9CNNntBNDn5lM7dHX8TLFkbaHQBOshqiiWGaHOEjYII",
    "iterations": 600000
  },
  {
    "id": "cd",
    "salt": "vZaq0Vjj3tU7t39kqXsK9g",
    "verifier": "rh090uQJR55zcXIPUlwVpE9ZWD6W8Av14ZpB_skoN-o",
    "iterations": 600000
  },
  {
    "id": "dir",
    "salt": "nNWFEa4hGimQJxxSFc_L1w",
    "verifier": "dTBfoMyHu6Yrg-f7ggyN_xxWZ5OAbwWEqRWgqMr2O7c",
    "iterations": 600000
  }
];
 const value=Object.freeze(rows.map(Object.freeze));
 if(typeof module==="object"&&module.exports)module.exports=value;else root.SigaAccountSeeds=value;
})(typeof window!=="undefined"?window:globalThis);
