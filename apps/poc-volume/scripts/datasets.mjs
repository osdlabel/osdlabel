/**
 * Public CT volumes for the bench. No login, no data-use agreement.
 *
 * Checked on 2026-12-22: every file below was downloaded and converted with
 * fetch-data.mjs, which is where the dimensions and hashes come from.
 * Licences: `wholebody` is per originating site in the dataset's data card
 * (ENHANCE-PET/MOOSE, DATA_CARD.md) and AWS Open Data registry entry, and the
 * bucket's CT-details.xlsx gives case 1215 as University Hospital Leipzig
 * (CC BY 4.0). That dataset also has longer scans (up to 512x512x2651), but
 * those come from AutoPET and are CC BY-NC 4.0. The other two are the
 * per-series licence in the Imaging Data Commons index (idc-index-data 26.0.0).
 */
export const DATASETS = {
  wholebody: {
    title: 'ENHANCE.PET 1.6k, CT 1215 (University Hospital Leipzig)',
    license: 'CC BY 4.0',
    citation: 'Ferrara et al., Scientific Data 13, 869 (2026), doi:10.1038/s41597-026-07218-y',
    dims: [512, 512, 975],
    downloadBytes: 237510902,
    kind: 'file',
    url: 'https://enhance-pet-1-6k.s3.us-west-2.amazonaws.com/imaging-data/images/CT/1215.nii.gz',
    out: 'wholebody-512x512x975.nii.gz',
    sha256: '9eacd22e37561ab279ef3bce359a03b30304a877c77e35601f467ba80c6f9821',
  },
  highres: {
    title: 'CPTAC-LUAD, patient C3N-03765, series "HiRes lung" (NCI Imaging Data Commons)',
    license: 'CC BY 4.0',
    citation: 'CPTAC-LUAD, The Cancer Imaging Archive, doi:10.7937/k9/tcia.2018.pat12tbs',
    dims: [1024, 1024, 606],
    kind: 'dicom-series',
    bucket: 'https://idc-open-data.s3.amazonaws.com',
    prefix: 'adcd177a-13a6-4874-b25f-cfadefd6c0e0/',
    out: 'highres-1024x1024x606.nii',
    sha256: '57fe5483eba8e29009bf0b06583c87616410eb6a03bf6f7e562640b5f9312e58',
  },
  'visible-human': {
    title: 'NLM Visible Human Project, female, whole-body CT (NCI Imaging Data Commons)',
    license: 'CC BY 4.0',
    citation: 'NLM Visible Human Project in IDC, doi:10.5281/zenodo.24544425',
    dims: [996, 992, 1734],
    kind: 'dicom-series',
    bucket: 'https://idc-open-data.s3.amazonaws.com',
    prefix: '7bd3342b-5c2d-4448-a271-8ae5f792433b/',
    out: 'visible-human-996x992x1734.nii',
    sha256: '01b86c88fcde7f2751a40202ac3b0b1698435492568c7933aa1374b3af8ae7fe',
  },
};
